import { InjectQueue } from '@nestjs/bullmq';
import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import { OrderItem, OrderStatus, Prisma } from '@prisma/client';
import { Queue } from 'bullmq';
import { Paginated } from '../../common/dto/pagination.dto';
import { AppException } from '../../common/exceptions/app.exception';
import { ErrorCode } from '../../common/exceptions/error-codes';
import { Principal } from '../../common/types/principal';
import { toRupees } from '../../common/utils/money.util';
import { isEmail, normalizeEmail, normalizePhone } from '../../common/utils/text.util';
import { AppConfig } from '../../config/app-config.service';
import { PrismaService, Tx } from '../../infrastructure/prisma/prisma.service';
import { SequenceService } from '../../infrastructure/prisma/sequence.service';
import { JOBS, QUEUES } from '../../infrastructure/queue/queues';
import { RazorpayService } from '../../infrastructure/razorpay/razorpay.service';
import { CheckoutService, PricedLine } from '../checkout/checkout.service';
import { PricingService } from '../discounts/pricing.service';
import { NotificationsService } from '../notifications/notifications.service';
import {
  AdminOrderDto,
  AdminOrderQueryDto,
  CheckoutPaymentDto,
  CreateOrderDto,
  CreateOrderResponseDto,
  OrderDto,
  TrackedOrderDto,
  UpdateOrderDto,
} from './dto/order.dto';
import { adminOrderInclude, FullOrder, orderInclude, toAdminOrderDto, toOrderDto, toTrackedOrderDto } from './order.mapper';
import { allowedNext, canTransition } from './order-status';

type Actor = { type: 'customer' | 'admin' | 'system' | 'razorpay'; id?: string };

export interface MarkPaidResult {
  orderId: string;
  alreadyProcessed: boolean;
  confirmed: boolean;
}

@Injectable()
export class OrdersService {
  private readonly logger = new Logger(OrdersService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly sequences: SequenceService,
    private readonly checkout: CheckoutService,
    private readonly pricing: PricingService,
    private readonly razorpay: RazorpayService,
    private readonly notifications: NotificationsService,
    private readonly config: AppConfig,
    @InjectQueue(QUEUES.ORDERS) private readonly queue: Queue,
  ) {}

  async create(dto: CreateOrderDto, user?: Principal): Promise<CreateOrderResponseDto> {
    const cart = await this.checkout.price(dto.items, dto.couponCode, true);
    const customerId = user?.typ === 'customer' ? user.sub : null;
    const isOnline = dto.paymentMethod === 'RAZORPAY';
    const expiresAt = isOnline ? new Date(Date.now() + this.config.get('ORDER_PAYMENT_TTL_MINUTES') * 60_000) : null;

    const order = await this.prisma.$transaction(
      async (tx) => {
        await this.reserveStock(tx, cart.lines);
        if (cart.coupon) await this.pricing.redeem(cart.coupon.id, tx);
        const id = await this.sequences.nextOrderId(tx);
        return tx.order.create({
          data: {
            id,
            customerId,
            customerName: dto.customerName,
            phone: normalizePhone(dto.phone),
            email: dto.email,
            instagramUsername: dto.instagramUsername ? `@${dto.instagramUsername.replace(/^@/, '')}` : null,
            deliveryAddress: dto.deliveryAddress,
            city: dto.city,
            state: dto.state,
            pincode: dto.pincode,
            subtotalPaise: cart.subtotalPaise,
            discountPaise: cart.couponDiscountPaise,
            shippingPaise: cart.shippingPaise,
            totalPaise: cart.totalPaise,
            couponCode: cart.coupon?.code ?? null,
            customerNotes: dto.customerNotes || null,
            giftMessage: dto.giftMessage || null,
            preferredContact: dto.preferredContact ?? 'WhatsApp',
            paymentMethod: dto.paymentMethod,
            paymentStatus: 'PENDING',
            expiresAt,
            items: {
              create: cart.lines.map((l) => ({
                productId: l.product.id,
                variantId: l.variant?.id ?? null,
                productName: l.product.name,
                productImage: l.product.images[0] ?? null,
                variantName: l.variant?.name ?? null,
                unitPricePaise: l.unitPricePaise,
                listPricePaise: l.listPricePaise,
                quantity: l.quantity,
                customization: l.customization,
              })),
            },
            events: {
              create: {
                status: 'New',
                note: isOnline ? 'Order placed, awaiting online payment' : 'Order request placed; we will contact you to confirm',
                actorType: 'customer',
                actorId: customerId,
              },
            },
          },
          include: orderInclude,
        });
      },
      { timeout: 15_000 },
    );

    let payment: CheckoutPaymentDto | null = null;
    if (isOnline) {
      try {
        const rzp = await this.razorpay.createOrder(order.totalPaise, order.id, { orderId: order.id, customerName: order.customerName });
        await this.prisma.payment.create({
          data: { orderId: order.id, providerOrderId: rzp.id, amountPaise: rzp.amount, simulated: rzp.simulated },
        });
        await this.queue.add(JOBS.EXPIRE_ORDER, { orderId: order.id }, { jobId: `expire-${order.id}`, delay: expiresAt!.getTime() - Date.now(), attempts: 3 });
        payment = {
          provider: 'razorpay',
          keyId: this.razorpay.keyId,
          razorpayOrderId: rzp.id,
          amount: rzp.amount,
          currency: rzp.currency,
          simulated: rzp.simulated,
          expiresAt,
        };
      } catch (err) {
        await this.cancel(order.id, 'Online payment could not be started', { type: 'system' });
        throw err;
      }
    } else {
      await this.notifications.orderPlaced(order);
    }

    return {
      order: toOrderDto(order),
      payment,
      message: isOnline
        ? `Order ${order.id} created. Complete the payment to confirm it.`
        : `Order ${order.id} placed! We will contact you on ${order.preferredContact} shortly.`,
    };
  }

  async track(orderId: string, contact: string): Promise<TrackedOrderDto> {
    const order = await this.prisma.order.findUnique({ where: { id: orderId.toUpperCase() }, include: orderInclude });
    const matches =
      order &&
      (isEmail(contact) ? order.email === normalizeEmail(contact) : normalizePhone(contact).length === 10 && order.phone === normalizePhone(contact));
    if (!order || !matches) {
      throw new AppException(
        ErrorCode.NOT_FOUND,
        'We could not find an order with these details. Check the order ID and the phone or email used at checkout.',
        HttpStatus.NOT_FOUND,
      );
    }
    return toTrackedOrderDto(order);
  }

  async listForCustomer(customerId: string, q: { page: number; limit: number; skip: number }): Promise<Paginated<OrderDto>> {
    const where = { customerId };
    const [rows, total] = await Promise.all([
      this.prisma.order.findMany({ where, include: orderInclude, orderBy: { createdAt: 'desc' }, skip: q.skip, take: q.limit }),
      this.prisma.order.count({ where }),
    ]);
    return Paginated.of(rows.map(toOrderDto), total, q);
  }

  async getForCustomer(customerId: string, id: string): Promise<OrderDto> {
    const order = await this.prisma.order.findFirst({ where: { id: id.toUpperCase(), customerId }, include: orderInclude });
    if (!order) throw AppException.notFound('Order', id);
    return toOrderDto(order);
  }

  async adminList(q: AdminOrderQueryDto): Promise<Paginated<AdminOrderDto>> {
    const where: Prisma.OrderWhereInput = {
      ...(q.status ? { status: q.status } : {}),
      ...(q.paymentStatus ? { paymentStatus: q.paymentStatus } : {}),
      ...(q.paymentMethod ? { paymentMethod: q.paymentMethod } : {}),
      ...(q.from || q.to ? { createdAt: { ...(q.from ? { gte: q.from } : {}), ...(q.to ? { lte: q.to } : {}) } } : {}),
      ...(q.search
        ? {
            OR: [
              { id: { contains: q.search, mode: 'insensitive' } },
              { customerName: { contains: q.search, mode: 'insensitive' } },
              { email: { contains: q.search, mode: 'insensitive' } },
              { instagramUsername: { contains: q.search, mode: 'insensitive' } },
              ...(q.search.replace(/\D/g, '').length >= 4 ? [{ phone: { contains: q.search.replace(/\D/g, '') } }] : []),
            ],
          }
        : {}),
    };
    const [rows, total, counts] = await Promise.all([
      this.prisma.order.findMany({ where, include: adminOrderInclude, orderBy: { createdAt: 'desc' }, skip: q.skip, take: q.limit }),
      this.prisma.order.count({ where }),
      this.prisma.order.groupBy({ by: ['status'], _count: { _all: true } }),
    ]);
    const statusCounts = Object.fromEntries(counts.map((c) => [c.status, c._count._all]));
    return Paginated.of(rows.map(toAdminOrderDto), total, q, { statusCounts });
  }

  async adminGet(id: string): Promise<AdminOrderDto & { allowedNextStatuses: OrderStatus[] }> {
    const order = await this.findFull(id);
    return { ...toAdminOrderDto(order), allowedNextStatuses: allowedNext(order.status) };
  }

  async adminUpdate(id: string, dto: UpdateOrderDto, admin: Principal): Promise<AdminOrderDto> {
    const current = await this.findFull(id);
    const statusChanged = dto.status !== undefined && dto.status !== current.status;
    if (statusChanged && !canTransition(current.status, dto.status!)) {
      throw new AppException(
        ErrorCode.INVALID_TRANSITION,
        `Cannot move an order from ${current.status} to ${dto.status}.`,
        HttpStatus.CONFLICT,
        [{ message: `Allowed: ${allowedNext(current.status).join(', ') || 'none'}` }],
      );
    }

    await this.prisma.$transaction(async (tx) => {
      const data: Prisma.OrderUpdateInput = {};
      if (dto.internalNotes !== undefined) data.internalNotes = dto.internalNotes || null;
      if (statusChanged) {
        data.status = dto.status;
        if (dto.status === 'Cancelled') {
          data.expiresAt = null;
          if (!current.stockReleased) {
            await this.releaseStock(tx, current.items);
            data.stockReleased = true;
          }
        }
        data.events = {
          create: { status: dto.status!, note: dto.statusNote || `Status updated to ${dto.status}`, actorType: 'admin', actorId: admin.sub },
        };
      }
      await tx.order.update({ where: { id: current.id }, data });
    });

    if (statusChanged && dto.notifyCustomer !== false) {
      await this.notifications.orderStatusChanged(current, dto.status!, dto.statusNote);
    }
    return toAdminOrderDto(await this.findFull(current.id));
  }

  async adminDelete(id: string): Promise<string> {
    const order = await this.findFull(id);
    await this.prisma.$transaction(async (tx) => {
      if (!order.stockReleased && !['Shipped', 'Delivered', 'Cancelled'].includes(order.status)) {
        await this.releaseStock(tx, order.items);
      }
      await tx.order.delete({ where: { id: order.id } });
    });
    return order.id;
  }

  async markPaid(providerOrderId: string, providerPaymentId: string, actor: Actor): Promise<MarkPaidResult> {
    const result = await this.prisma.$transaction(async (tx) => {
      const payment = await tx.payment.findUnique({ where: { providerOrderId }, include: { order: true } });
      if (!payment) throw AppException.notFound('Payment', providerOrderId);
      if (payment.status === 'PAID' || payment.status === 'REFUNDED') {
        return { orderId: payment.orderId, alreadyProcessed: true, confirmed: false };
      }
      await tx.payment.update({ where: { id: payment.id }, data: { status: 'PAID', providerPaymentId } });

      const order = payment.order;
      if (order.status === 'Cancelled') {
        await tx.order.update({
          where: { id: order.id },
          data: {
            paymentStatus: 'PAID',
            internalNotes: `${order.internalNotes ?? ''}\nPayment ${providerPaymentId} arrived after cancellation; refund or restore manually.`.trim(),
            events: { create: { status: 'Cancelled', note: 'Payment received after cancellation; the shop will contact you', actorType: actor.type } },
          },
        });
        return { orderId: order.id, alreadyProcessed: false, confirmed: false };
      }

      const confirm = order.status === 'New';
      await tx.order.update({
        where: { id: order.id },
        data: {
          paymentStatus: 'PAID',
          expiresAt: null,
          ...(confirm ? { status: 'Confirmed' } : {}),
          events: {
            create: { status: confirm ? 'Confirmed' : order.status, note: 'Payment received online', actorType: actor.type, actorId: actor.id },
          },
        },
      });
      return { orderId: order.id, alreadyProcessed: false, confirmed: confirm };
    });

    if (!result.alreadyProcessed) {
      await this.queue.remove(`expire-${result.orderId}`).catch(() => undefined);
      const order = await this.prisma.order.findUniqueOrThrow({ where: { id: result.orderId } });
      await this.notifications.orderPlaced(order);
    }
    return result;
  }

  async markPaymentFailed(providerOrderId: string, reason: string): Promise<void> {
    const payment = await this.prisma.payment.findUnique({ where: { providerOrderId } });
    if (!payment || payment.status !== 'PENDING') return;
    await this.prisma.payment.update({ where: { id: payment.id }, data: { failureReason: reason.slice(0, 300) } });
    await this.prisma.orderStatusEvent.create({
      data: { orderId: payment.orderId, status: 'New', note: `Payment attempt failed: ${reason.slice(0, 150)}`, actorType: 'razorpay' },
    });
  }

  async markRefunded(providerPaymentId: string, amountPaise: number, refundId: string): Promise<void> {
    const payment = await this.prisma.payment.findUnique({ where: { providerPaymentId } });
    if (!payment) return;
    await this.prisma.$transaction([
      this.prisma.payment.update({ where: { id: payment.id }, data: { status: 'REFUNDED' } }),
      this.prisma.order.update({
        where: { id: payment.orderId },
        data: {
          paymentStatus: 'REFUNDED',
          events: { create: { status: 'Cancelled', note: `Refund of ₹${toRupees(amountPaise)} processed (${refundId})`, actorType: 'razorpay' } },
        },
      }),
    ]);
  }

  async expire(orderId: string): Promise<boolean> {
    const expired = await this.prisma.$transaction(async (tx) => {
      const claimed = await tx.order.updateMany({
        where: { id: orderId, status: 'New', paymentMethod: 'RAZORPAY', paymentStatus: 'PENDING', stockReleased: false, expiresAt: { lte: new Date() } },
        data: { status: 'Cancelled', stockReleased: true, expiresAt: null },
      });
      if (!claimed.count) return false;
      const items = await tx.orderItem.findMany({ where: { orderId } });
      await this.releaseStock(tx, items);
      await tx.orderStatusEvent.create({ data: { orderId, status: 'Cancelled', note: 'Payment was not completed in time', actorType: 'system' } });
      await tx.payment.updateMany({ where: { orderId, status: 'PENDING' }, data: { status: 'FAILED', failureReason: 'expired' } });
      return true;
    });
    if (expired) this.logger.log(`Order ${orderId} expired and released its stock`);
    return expired;
  }

  async expireOverdue(): Promise<number> {
    const overdue = await this.prisma.order.findMany({
      where: { status: 'New', paymentMethod: 'RAZORPAY', paymentStatus: 'PENDING', stockReleased: false, expiresAt: { lte: new Date() } },
      select: { id: true },
      take: 200,
    });
    let n = 0;
    for (const o of overdue) if (await this.expire(o.id)) n++;
    return n;
  }

  private async cancel(orderId: string, note: string, actor: Actor): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const claimed = await tx.order.updateMany({
        where: { id: orderId, stockReleased: false },
        data: { status: 'Cancelled', stockReleased: true, expiresAt: null },
      });
      if (!claimed.count) return;
      const items = await tx.orderItem.findMany({ where: { orderId } });
      await this.releaseStock(tx, items);
      await tx.orderStatusEvent.create({ data: { orderId, status: 'Cancelled', note, actorType: actor.type, actorId: actor.id } });
    });
  }

  private async reserveStock(tx: Tx, lines: PricedLine[]): Promise<void> {
    for (const l of lines) {
      if (l.variant) {
        const v = await tx.productVariant.updateMany({
          where: { id: l.variant.id, stock: { gte: l.quantity } },
          data: { stock: { decrement: l.quantity } },
        });
        if (!v.count) throw this.outOfStock(l);
      }
      const p = await tx.product.updateMany({
        where: { id: l.product.id, stock: { gte: l.quantity }, deletedAt: null },
        data: { stock: { decrement: l.quantity } },
      });
      if (!p.count) throw this.outOfStock(l);
    }
    const ids = [...new Set(lines.map((l) => l.product.id))];
    await tx.product.updateMany({ where: { id: { in: ids }, stock: { lte: 0 }, status: 'active' }, data: { status: 'out_of_stock' } });
  }

  private async releaseStock(tx: Tx, items: OrderItem[]): Promise<void> {
    for (const i of items) {
      if (!i.productId) continue;
      if (i.variantId) {
        await tx.productVariant.updateMany({ where: { id: i.variantId }, data: { stock: { increment: i.quantity } } });
      }
      await tx.product.updateMany({ where: { id: i.productId }, data: { stock: { increment: i.quantity } } });
    }
    const ids = [...new Set(items.map((i) => i.productId).filter((x): x is string => Boolean(x)))];
    await tx.product.updateMany({ where: { id: { in: ids }, stock: { gt: 0 }, status: 'out_of_stock' }, data: { status: 'active' } });
  }

  private outOfStock(l: PricedLine): AppException {
    const name = `${l.product.name}${l.variant ? ` (${l.variant.name})` : ''}`;
    return new AppException(ErrorCode.OUT_OF_STOCK, `${name} just sold out or has fewer items left than requested.`, HttpStatus.CONFLICT, [
      { productId: l.product.id, variantId: l.variant?.id, message: 'insufficient stock' },
    ]);
  }

  private async findFull(id: string): Promise<FullOrder> {
    const order = await this.prisma.order.findUnique({ where: { id: id.toUpperCase() }, include: adminOrderInclude });
    if (!order) throw AppException.notFound('Order', id);
    return order;
  }
}
