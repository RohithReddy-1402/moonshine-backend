import { Injectable } from '@nestjs/common';
import { Discount, Prisma } from '@prisma/client';
import { AppException } from '../../common/exceptions/app.exception';
import { toPaise, toRupeesOrNull } from '../../common/utils/money.util';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import { CreateDiscountDto, DiscountDto, UpdateDiscountDto } from './dto/discount.dto';
import { PricingService } from './pricing.service';

@Injectable()
export class DiscountsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly pricing: PricingService,
  ) {}

  async list(): Promise<DiscountDto[]> {
    const rows = await this.prisma.discount.findMany({ orderBy: { createdAt: 'desc' } });
    return rows.map((d) => this.toDto(d));
  }

  async create(dto: CreateDiscountDto): Promise<{ discount: DiscountDto; affectedProducts: number }> {
    const data = await this.toData(dto);
    const d = await this.prisma.discount.create({ data: data as Prisma.DiscountCreateInput });
    const affectedProducts = d.code ? 0 : await this.pricing.recompute();
    return { discount: this.toDto(d), affectedProducts };
  }

  async update(id: string, dto: UpdateDiscountDto): Promise<{ discount: DiscountDto; affectedProducts: number }> {
    const existing = await this.find(id);
    const merged = { targetType: existing.targetType, ...dto };
    const data = await this.toData(merged as CreateDiscountDto, true);
    const d = await this.prisma.discount.update({ where: { id }, data });
    const affectedProducts = d.code && existing.code ? 0 : await this.pricing.recompute();
    return { discount: this.toDto(d), affectedProducts };
  }

  async remove(id: string): Promise<Discount> {
    const d = await this.find(id);
    await this.prisma.discount.delete({ where: { id } });
    if (!d.code) await this.pricing.recompute();
    return d;
  }

  private async find(id: string): Promise<Discount> {
    const d = await this.prisma.discount.findUnique({ where: { id } });
    if (!d) throw AppException.notFound('Discount', id);
    return d;
  }

  private async toData(dto: Partial<CreateDiscountDto>, partial = false): Promise<Prisma.DiscountUpdateInput> {
    let targetId: string | null | undefined = undefined;
    if (dto.targetType === 'all') targetId = null;
    else if (dto.targetId) targetId = await this.resolveTarget(dto.targetType!, dto.targetId);
    else if (!partial) throw AppException.badRequest('targetId is required for product or category discounts.');
    if (dto.startDate && dto.endDate && dto.endDate <= dto.startDate) {
      throw AppException.badRequest('endDate must be after startDate.');
    }
    return {
      ...(dto.title !== undefined ? { title: dto.title } : {}),
      ...(dto.discountPercent !== undefined ? { percent: dto.discountPercent } : {}),
      ...(dto.targetType !== undefined ? { targetType: dto.targetType } : {}),
      ...(targetId !== undefined ? { targetId } : {}),
      ...(dto.code !== undefined ? { code: dto.code || null } : {}),
      ...(dto.startDate !== undefined ? { startsAt: dto.startDate } : {}),
      ...(dto.endDate !== undefined ? { endsAt: dto.endDate } : {}),
      ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
      ...(dto.minOrderAmount !== undefined ? { minOrderPaise: dto.minOrderAmount === null ? null : toPaise(dto.minOrderAmount) } : {}),
      ...(dto.maxRedemptions !== undefined ? { maxRedemptions: dto.maxRedemptions } : {}),
    };
  }

  private async resolveTarget(type: string, idOrSlug: string): Promise<string> {
    if (type === 'category') {
      const c = await this.prisma.category.findFirst({ where: { OR: [{ id: idOrSlug }, { slug: idOrSlug }] } });
      if (!c) throw AppException.notFound('Category', idOrSlug);
      return c.id;
    }
    const p = await this.prisma.product.findFirst({ where: { OR: [{ id: idOrSlug }, { slug: idOrSlug }], deletedAt: null } });
    if (!p) throw AppException.notFound('Product', idOrSlug);
    return p.id;
  }

  private toDto(d: Discount): DiscountDto {
    const now = new Date();
    let state: DiscountDto['state'] = 'active';
    if (!d.isActive) state = 'inactive';
    else if (d.endsAt && d.endsAt <= now) state = 'expired';
    else if (d.startsAt > now) state = 'scheduled';
    else if (d.maxRedemptions !== null && d.redemptionCount >= d.maxRedemptions) state = 'exhausted';
    return {
      id: d.id,
      title: d.title,
      discountPercent: d.percent,
      targetType: d.targetType,
      targetId: d.targetId,
      code: d.code,
      kind: d.code ? 'coupon' : 'automatic',
      state,
      startDate: d.startsAt,
      endDate: d.endsAt,
      isActive: d.isActive,
      minOrderAmount: toRupeesOrNull(d.minOrderPaise),
      maxRedemptions: d.maxRedemptions,
      redemptionCount: d.redemptionCount,
      createdAt: d.createdAt,
    };
  }
}
