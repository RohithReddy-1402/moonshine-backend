import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import { Discount } from '@prisma/client';
import { AppException } from '../../common/exceptions/app.exception';
import { ErrorCode } from '../../common/exceptions/error-codes';
import { applyPercent, formatInr } from '../../common/utils/money.util';
import { PrismaService, Tx } from '../../infrastructure/prisma/prisma.service';

export interface PricedLineRef {
  productId: string;
  categoryId: string;
  lineTotalPaise: number;
}

export interface CouponResult {
  discount: Discount;
  amountPaise: number;
}

@Injectable()
export class PricingService {
  private readonly logger = new Logger(PricingService.name);

  constructor(private readonly prisma: PrismaService) {}

  isLive(d: Discount, now = new Date()): boolean {
    return d.isActive && d.startsAt <= now && (!d.endsAt || d.endsAt > now);
  }

  targets(d: Discount, productId: string, categoryId: string): boolean {
    if (d.targetType === 'all') return true;
    if (d.targetType === 'category') return d.targetId === categoryId;
    return d.targetId === productId;
  }

  bestAutoPercent(productId: string, categoryId: string, discounts: Discount[], now = new Date()): number {
    return discounts
      .filter((d) => !d.code && this.isLive(d, now) && this.targets(d, productId, categoryId))
      .reduce((best, d) => Math.max(best, d.percent), 0);
  }

  effectivePrice(listPaise: number, salePaise: number | null, autoPercent: number): number {
    const base = salePaise !== null && salePaise < listPaise ? salePaise : listPaise;
    return autoPercent > 0 ? Math.min(base, applyPercent(listPaise, autoPercent)) : base;
  }

  async recompute(productIds?: string[], tx?: Tx): Promise<number> {
    const db = tx ?? this.prisma;
    const now = new Date();
    const discounts = await db.discount.findMany({ where: { code: null, isActive: true } });
    const products = await db.product.findMany({
      where: { deletedAt: null, ...(productIds ? { id: { in: productIds } } : {}) },
      select: {
        id: true,
        categoryId: true,
        pricePaise: true,
        salePricePaise: true,
        effectivePricePaise: true,
        variants: { select: { id: true, pricePaise: true, salePricePaise: true, effectivePricePaise: true } },
      },
    });
    let changed = 0;
    for (const p of products) {
      const pct = this.bestAutoPercent(p.id, p.categoryId, discounts, now);
      const eff = this.effectivePrice(p.pricePaise, p.salePricePaise, pct);
      if (eff !== p.effectivePricePaise) {
        await db.product.update({ where: { id: p.id }, data: { effectivePricePaise: eff } });
        changed++;
      }
      for (const v of p.variants) {
        const veff = this.effectivePrice(v.pricePaise, v.salePricePaise, pct);
        if (veff !== v.effectivePricePaise) {
          await db.productVariant.update({ where: { id: v.id }, data: { effectivePricePaise: veff } });
        }
      }
    }
    if (changed) this.logger.log(`Recomputed effective prices for ${changed} product(s)`);
    return changed;
  }

  async resolveCoupon(code: string, lines: PricedLineRef[], subtotalPaise: number, now = new Date()): Promise<CouponResult> {
    const d = await this.prisma.discount.findUnique({ where: { code: code.trim().toUpperCase() } });
    const invalid = (message: string) => new AppException(ErrorCode.INVALID_COUPON, message, HttpStatus.UNPROCESSABLE_ENTITY);
    if (!d || !d.isActive) throw invalid(`Coupon "${code}" is not valid.`);
    if (d.startsAt > now) throw invalid(`Coupon "${d.code}" is not active yet.`);
    if (d.endsAt && d.endsAt <= now) throw invalid(`Coupon "${d.code}" has expired.`);
    if (d.maxRedemptions !== null && d.redemptionCount >= d.maxRedemptions) throw invalid(`Coupon "${d.code}" has been fully redeemed.`);
    if (d.minOrderPaise !== null && subtotalPaise < d.minOrderPaise) {
      throw invalid(`Coupon "${d.code}" needs a minimum order of ${formatInr(d.minOrderPaise)}.`);
    }
    const eligible = lines.filter((l) => this.targets(d, l.productId, l.categoryId)).reduce((s, l) => s + l.lineTotalPaise, 0);
    if (eligible <= 0) throw invalid(`Coupon "${d.code}" does not apply to the items in your cart.`);
    return { discount: d, amountPaise: Math.round((eligible * d.percent) / 100) };
  }

  async redeem(discountId: string, tx: Tx): Promise<void> {
    const res = await tx.$executeRaw`
      UPDATE discounts SET redemption_count = redemption_count + 1, updated_at = NOW()
      WHERE id = ${discountId} AND (max_redemptions IS NULL OR redemption_count < max_redemptions)
    `;
    if (res === 0) {
      throw new AppException(ErrorCode.INVALID_COUPON, 'This coupon has just been fully redeemed.', HttpStatus.CONFLICT);
    }
  }
}
