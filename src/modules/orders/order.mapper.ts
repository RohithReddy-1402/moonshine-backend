import { Order, OrderItem, OrderStatusEvent, Payment } from '@prisma/client';
import { toRupees } from '../../common/utils/money.util';
import { maskEmail, maskPhone } from '../../common/utils/text.util';
import { AdminOrderDto, OrderDto, OrderItemDto, TrackedOrderDto } from './dto/order.dto';

export type FullOrder = Order & { items: OrderItem[]; events: OrderStatusEvent[]; payments?: Payment[] };

export const orderInclude = {
  items: true,
  events: { orderBy: { createdAt: 'asc' as const } },
};

export const adminOrderInclude = {
  ...orderInclude,
  payments: { orderBy: { createdAt: 'desc' as const } },
};

function toItem(i: OrderItem): OrderItemDto {
  return {
    productId: i.productId,
    variantId: i.variantId,
    productName: i.productName,
    productImage: i.productImage,
    variantName: i.variantName,
    price: toRupees(i.unitPricePaise),
    listPrice: toRupees(i.listPricePaise),
    quantity: i.quantity,
    lineTotal: toRupees(i.unitPricePaise * i.quantity),
    customizationDetails: (i.customization ?? {}) as Record<string, string>,
  };
}

function timeline(o: FullOrder) {
  return o.events.map((e) => ({ status: e.status, note: e.note, timestamp: e.createdAt }));
}

export function toOrderDto(o: FullOrder): OrderDto {
  return {
    id: o.id,
    customerName: o.customerName,
    phone: o.phone,
    email: o.email,
    instagramUsername: o.instagramUsername,
    deliveryAddress: o.deliveryAddress,
    city: o.city,
    state: o.state,
    pincode: o.pincode,
    items: o.items.map(toItem),
    subtotal: toRupees(o.subtotalPaise),
    discountTotal: toRupees(o.discountPaise),
    shippingFee: toRupees(o.shippingPaise),
    totalAmount: toRupees(o.totalPaise),
    couponCode: o.couponCode,
    customerNotes: o.customerNotes,
    giftMessage: o.giftMessage,
    preferredContact: o.preferredContact,
    status: o.status,
    paymentMethod: o.paymentMethod,
    paymentStatus: o.paymentStatus,
    statusHistory: timeline(o),
    createdAt: o.createdAt,
    updatedAt: o.updatedAt,
  };
}

export function toAdminOrderDto(o: FullOrder): AdminOrderDto {
  return {
    ...toOrderDto(o),
    customerId: o.customerId,
    internalNotes: o.internalNotes,
    stockReleased: o.stockReleased,
    expiresAt: o.expiresAt,
    payments: (o.payments ?? []).map((p) => ({
      id: p.id,
      provider: p.provider,
      providerOrderId: p.providerOrderId,
      providerPaymentId: p.providerPaymentId,
      amount: toRupees(p.amountPaise),
      status: p.status,
      simulated: p.simulated,
      createdAt: p.createdAt,
    })),
  };
}

export function toTrackedOrderDto(o: FullOrder): TrackedOrderDto {
  return {
    id: o.id,
    customerName: o.customerName.split(' ')[0],
    maskedPhone: maskPhone(o.phone),
    maskedEmail: maskEmail(o.email),
    city: o.city,
    state: o.state,
    pincode: o.pincode,
    items: o.items.map(toItem),
    subtotal: toRupees(o.subtotalPaise),
    discountTotal: toRupees(o.discountPaise),
    shippingFee: toRupees(o.shippingPaise),
    totalAmount: toRupees(o.totalPaise),
    status: o.status,
    paymentStatus: o.paymentStatus,
    paymentMethod: o.paymentMethod,
    preferredContact: o.preferredContact,
    statusHistory: timeline(o),
    createdAt: o.createdAt,
    updatedAt: o.updatedAt,
  };
}
