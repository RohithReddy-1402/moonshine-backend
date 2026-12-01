import { Discount } from '@prisma/client';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import { PricingService } from './pricing.service';

const discount = (over: Partial<Discount>): Discount => ({
  id: 'd1',
  title: 'Sale',
  percent: 10,
  targetType: 'all',
  targetId: null,
  code: null,
  startsAt: new Date('2026-01-01'),
  endsAt: null,
  isActive: true,
  minOrderPaise: null,
  maxRedemptions: null,
  redemptionCount: 0,
  createdAt: new Date(),
  updatedAt: new Date(),
  ...over,
});

describe('PricingService', () => {
  const prisma = { discount: { findUnique: jest.fn() } } as unknown as PrismaService;
  const pricing = new PricingService(prisma);
  const now = new Date('2026-11-28');

  it('picks the best live automatic discount for a product', () => {
    const list = [
      discount({ id: 'a', percent: 10 }),
      discount({ id: 'b', percent: 25, targetType: 'category', targetId: 'candles' }),
      discount({ id: 'c', percent: 40, targetType: 'product', targetId: 'other' }),
      discount({ id: 'd', percent: 50, code: 'COUPON' }),
      discount({ id: 'e', percent: 60, endsAt: new Date('2026-06-01') }),
      discount({ id: 'f', percent: 70, isActive: false }),
    ];
    expect(pricing.bestAutoPercent('p1', 'candles', list, now)).toBe(25);
    expect(pricing.bestAutoPercent('p1', 'resin', list, now)).toBe(10);
  });

  it('uses the lower of manual sale price and automatic discount', () => {
    expect(pricing.effectivePrice(100_000, 80_000, 10)).toBe(80_000);
    expect(pricing.effectivePrice(100_000, 95_000, 10)).toBe(90_000);
    expect(pricing.effectivePrice(100_000, null, 0)).toBe(100_000);
    expect(pricing.effectivePrice(100_000, 120_000, 0)).toBe(100_000);
  });

  it('applies a coupon only to eligible lines', async () => {
    (prisma.discount.findUnique as jest.Mock).mockResolvedValue(discount({ code: 'CANDLE20', percent: 20, targetType: 'category', targetId: 'candles' }));
    const res = await pricing.resolveCoupon(
      'candle20',
      [
        { productId: 'p1', categoryId: 'candles', lineTotalPaise: 50_000 },
        { productId: 'p2', categoryId: 'resin', lineTotalPaise: 30_000 },
      ],
      80_000,
      now,
    );
    expect(res.amountPaise).toBe(10_000);
  });

  it('rejects coupons below the minimum order', async () => {
    (prisma.discount.findUnique as jest.Mock).mockResolvedValue(discount({ code: 'BIG', minOrderPaise: 200_000 }));
    await expect(pricing.resolveCoupon('BIG', [{ productId: 'p', categoryId: 'c', lineTotalPaise: 50_000 }], 50_000, now)).rejects.toThrow(/minimum order/);
  });

  it('rejects exhausted and expired coupons', async () => {
    (prisma.discount.findUnique as jest.Mock).mockResolvedValue(discount({ code: 'X', maxRedemptions: 5, redemptionCount: 5 }));
    await expect(pricing.resolveCoupon('X', [], 1, now)).rejects.toThrow(/fully redeemed/);
    (prisma.discount.findUnique as jest.Mock).mockResolvedValue(discount({ code: 'Y', endsAt: new Date('2026-01-02') }));
    await expect(pricing.resolveCoupon('Y', [], 1, now)).rejects.toThrow(/expired/);
  });
});
