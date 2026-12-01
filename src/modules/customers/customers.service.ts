import { Injectable } from '@nestjs/common';
import { Customer, CustomerAddress, Prisma } from '@prisma/client';
import { Paginated } from '../../common/dto/pagination.dto';
import { AppException } from '../../common/exceptions/app.exception';
import { toRupees } from '../../common/utils/money.util';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import {
  AddressDto,
  AdminCustomerDto,
  AdminCustomerQueryDto,
  CreateAddressDto,
  CustomerDto,
  UpdateAddressDto,
  UpdateMeDto,
} from './dto/customer.dto';

export type OtpChannel = 'email' | 'phone';

@Injectable()
export class CustomersService {
  constructor(private readonly prisma: PrismaService) {}

  async findOrCreate(channel: OtpChannel, identifier: string, name?: string): Promise<{ customer: Customer; isNew: boolean }> {
    const where = channel === 'email' ? { email: identifier } : { phone: identifier };
    const existing = await this.prisma.customer.findUnique({ where });
    if (existing) {
      await this.linkOrders(existing);
      return { customer: existing, isNew: false };
    }
    const fallbackName = channel === 'email' ? identifier.split('@')[0] : `Customer ${identifier.slice(-4)}`;
    const customer = await this.prisma.customer.create({ data: { ...where, name: name?.trim() || fallbackName } });
    await this.linkOrders(customer);
    return { customer, isNew: true };
  }

  async linkOrders(customer: Customer): Promise<void> {
    const or: Prisma.OrderWhereInput[] = [];
    if (customer.email) or.push({ email: customer.email });
    if (customer.phone) or.push({ phone: customer.phone });
    if (!or.length) return;
    await this.prisma.order.updateMany({ where: { customerId: null, OR: or }, data: { customerId: customer.id } });
    await this.prisma.review.updateMany({
      where: { customerId: null, customerEmail: customer.email ?? '__none__' },
      data: { customerId: customer.id },
    });
  }

  async findById(id: string): Promise<Customer> {
    const c = await this.prisma.customer.findUnique({ where: { id } });
    if (!c) throw AppException.notFound('Customer', id);
    return c;
  }

  async getMe(id: string): Promise<CustomerDto> {
    const c = await this.prisma.customer.findUnique({ where: { id }, include: { addresses: { orderBy: [{ isDefault: 'desc' }, { createdAt: 'asc' }] } } });
    if (!c) throw AppException.notFound('Customer', id);
    return this.toDto(c, c.addresses);
  }

  async updateMe(id: string, dto: UpdateMeDto): Promise<CustomerDto> {
    await this.prisma.customer.update({ where: { id }, data: { name: dto.name } });
    return this.getMe(id);
  }

  async listAddresses(customerId: string): Promise<AddressDto[]> {
    const rows = await this.prisma.customerAddress.findMany({ where: { customerId }, orderBy: [{ isDefault: 'desc' }, { createdAt: 'asc' }] });
    return rows.map(toAddressDto);
  }

  async addAddress(customerId: string, dto: CreateAddressDto): Promise<AddressDto> {
    return this.prisma.$transaction(async (tx) => {
      const count = await tx.customerAddress.count({ where: { customerId } });
      if (count >= 10) throw AppException.badRequest('You can save up to 10 addresses.');
      const isDefault = dto.isDefault ?? count === 0;
      if (isDefault) await tx.customerAddress.updateMany({ where: { customerId }, data: { isDefault: false } });
      const row = await tx.customerAddress.create({ data: { ...dto, customerId, isDefault } });
      return toAddressDto(row);
    });
  }

  async updateAddress(customerId: string, id: string, dto: UpdateAddressDto): Promise<AddressDto> {
    return this.prisma.$transaction(async (tx) => {
      const existing = await tx.customerAddress.findFirst({ where: { id, customerId } });
      if (!existing) throw AppException.notFound('Address', id);
      if (dto.isDefault) await tx.customerAddress.updateMany({ where: { customerId }, data: { isDefault: false } });
      const row = await tx.customerAddress.update({ where: { id }, data: dto });
      return toAddressDto(row);
    });
  }

  async deleteAddress(customerId: string, id: string): Promise<void> {
    const res = await this.prisma.customerAddress.deleteMany({ where: { id, customerId } });
    if (!res.count) throw AppException.notFound('Address', id);
  }

  async adminList(q: AdminCustomerQueryDto): Promise<Paginated<AdminCustomerDto>> {
    const where: Prisma.CustomerWhereInput = q.search
      ? {
          OR: [
            { name: { contains: q.search, mode: 'insensitive' } },
            { email: { contains: q.search, mode: 'insensitive' } },
            { phone: { contains: q.search.replace(/\D/g, '') || q.search } },
          ],
        }
      : {};
    const [rows, total] = await Promise.all([
      this.prisma.customer.findMany({ where, orderBy: { createdAt: 'desc' }, skip: q.skip, take: q.limit }),
      this.prisma.customer.count({ where }),
    ]);
    const ids = rows.map((r) => r.id);
    const [stats, lastOrders] = await Promise.all([
      this.prisma.order.groupBy({
        by: ['customerId'],
        where: { customerId: { in: ids }, status: { not: 'Cancelled' } },
        _sum: { totalPaise: true },
        _count: { _all: true },
      }),
      this.prisma.order.findMany({
        where: { customerId: { in: ids } },
        orderBy: { createdAt: 'desc' },
        distinct: ['customerId'],
        select: { id: true, customerId: true, createdAt: true },
      }),
    ]);
    const items = rows.map((c) => {
      const s = stats.find((x) => x.customerId === c.id);
      const last = lastOrders.find((x) => x.customerId === c.id);
      return {
        ...this.toDto(c),
        orderCount: s?._count._all ?? 0,
        totalSpent: toRupees(s?._sum.totalPaise ?? 0),
        lastOrderId: last?.id ?? null,
        lastOrderAt: last?.createdAt ?? null,
      };
    });
    return Paginated.of(items, total, q);
  }

  async adminDelete(id: string): Promise<Customer> {
    await this.findById(id);
    return this.prisma.customer.delete({ where: { id } });
  }

  toDto(c: Customer, addresses?: CustomerAddress[]): CustomerDto {
    return {
      id: c.id,
      name: c.name,
      email: c.email,
      phone: c.phone,
      createdAt: c.createdAt,
      ...(addresses ? { addresses: addresses.map(toAddressDto) } : {}),
    };
  }
}

function toAddressDto(a: CustomerAddress): AddressDto {
  return { id: a.id, label: a.label, line: a.line, city: a.city, state: a.state, pincode: a.pincode, isDefault: a.isDefault };
}
