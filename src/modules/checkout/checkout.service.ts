import { HttpStatus, Injectable } from '@nestjs/common';
import { Discount, Product, ProductVariant } from '@prisma/client';
import { AppException } from '../../common/exceptions/app.exception';
import { ErrorCode } from '../../common/exceptions/error-codes';
import { toRupees } from '../../common/utils/money.util';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import { PricingService } from '../discounts/pricing.service';
import { CustomizationFieldDto } from '../products/dto/product.dto';
import { SettingsService } from '../settings/settings.service';
import { CartItemDto, QuoteDto, QuoteIssueDto } from './dto/checkout.dto';

export const COLOUR_KEY = 'Colour';

export interface PricedLine {
  product: Product;
  variant: ProductVariant | null;
  quantity: number;
  unitPricePaise: number;
  listPricePaise: number;
  lineTotalPaise: number;
  available: number;
  customization: Record<string, string>;
}

export interface PricedCart {
  lines: PricedLine[];
  issues: QuoteIssueDto[];
  subtotalPaise: number;
  couponDiscountPaise: number;
  coupon: Discount | null;
  couponError: string | null;
  shippingPaise: number;
  totalPaise: number;
  freeShippingThresholdPaise: number;
}

@Injectable()
export class CheckoutService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly pricing: PricingService,
    private readonly settings: SettingsService,
  ) {}

  async quote(items: CartItemDto[], couponCode?: string): Promise<QuoteDto> {
    return this.toDto(await this.price(items, couponCode, false));
  }

  async price(items: CartItemDto[], couponCode: string | undefined, strict: boolean): Promise<PricedCart> {
    const ids = [...new Set(items.map((i) => i.productId))];
    const products = await this.prisma.product.findMany({
      where: { OR: [{ id: { in: ids } }, { slug: { in: ids } }], deletedAt: null },
      include: { variants: true },
    });

    const issues: QuoteIssueDto[] = [];
    const lines: PricedLine[] = [];
    const demand = new Map<string, number>();

    for (const item of items) {
      const product = products.find((p) => p.id === item.productId || p.slug === item.productId);
      if (!product || product.status === 'hidden') {
        issues.push({ productId: item.productId, code: ErrorCode.PRODUCT_UNAVAILABLE, message: 'This product is no longer available.' });
        continue;
      }
      let variant: ProductVariant | null = null;
      if (product.variants.length) {
        variant = product.variants.find((v) => v.id === item.variantId) ?? null;
        if (!variant) {
          issues.push({ productId: product.id, variantId: item.variantId, code: ErrorCode.PRODUCT_UNAVAILABLE, message: `Please choose an option for ${product.name}.` });
          continue;
        }
      }
      const stockKey = variant ? `v:${variant.id}` : `p:${product.id}`;
      const available = variant ? variant.stock : product.stock;
      const wanted = (demand.get(stockKey) ?? 0) + item.quantity;
      demand.set(stockKey, wanted);
      if (wanted > available) {
        issues.push({
          productId: product.id,
          variantId: variant?.id,
          code: ErrorCode.OUT_OF_STOCK,
          message: available > 0 ? `Only ${available} left of ${product.name}${variant ? ` (${variant.name})` : ''}.` : `${product.name} is out of stock.`,
        });
      }

      const { values, problems } = this.validateCustomization(product, item.customization);
      problems.forEach((message) => issues.push({ productId: product.id, variantId: variant?.id, code: ErrorCode.VALIDATION_FAILED, message }));

      const unitPricePaise = variant ? variant.effectivePricePaise : product.effectivePricePaise;
      const listPricePaise = variant ? variant.pricePaise : product.pricePaise;
      lines.push({
        product,
        variant,
        quantity: item.quantity,
        unitPricePaise,
        listPricePaise,
        lineTotalPaise: unitPricePaise * item.quantity,
        available,
        customization: values,
      });
    }

    if (strict && issues.length) {
      const first = issues[0];
      const status = first.code === ErrorCode.VALIDATION_FAILED ? HttpStatus.BAD_REQUEST : HttpStatus.CONFLICT;
      throw new AppException(first.code as ErrorCode, first.message, status, issues.map((i) => ({ ...i })));
    }

    const subtotalPaise = lines.reduce((s, l) => s + l.lineTotalPaise, 0);
    let coupon: Discount | null = null;
    let couponDiscountPaise = 0;
    let couponError: string | null = null;
    if (couponCode) {
      try {
        const res = await this.pricing.resolveCoupon(
          couponCode,
          lines.map((l) => ({ productId: l.product.id, categoryId: l.product.categoryId, lineTotalPaise: l.lineTotalPaise })),
          subtotalPaise,
        );
        coupon = res.discount;
        couponDiscountPaise = Math.min(res.amountPaise, subtotalPaise);
      } catch (err) {
        if (strict) throw err;
        couponError = err instanceof AppException ? err.message : 'Coupon could not be applied.';
      }
    }

    const settings = await this.settings.getRaw();
    const afterCoupon = subtotalPaise - couponDiscountPaise;
    const shippingPaise = lines.length ? this.settings.shippingFor(afterCoupon, settings) : 0;
    return {
      lines,
      issues,
      subtotalPaise,
      couponDiscountPaise,
      coupon,
      couponError,
      shippingPaise,
      totalPaise: afterCoupon + shippingPaise,
      freeShippingThresholdPaise: settings.freeShippingThresholdPaise,
    };
  }

  private validateCustomization(product: Product, input?: Record<string, string>): { values: Record<string, string>; problems: string[] } {
    const fields = (product.customizationFields ?? []) as unknown as CustomizationFieldDto[];
    const values: Record<string, string> = {};
    const problems: string[] = [];
    for (const f of fields) {
      const raw = input?.[f.label] ?? input?.[f.id];
      const value = typeof raw === 'string' ? raw.trim() : '';
      if (!value) {
        if (f.required) problems.push(`"${f.label}" is required for ${product.name}.`);
        continue;
      }
      const max = f.maxLength ?? (f.type === 'textarea' ? 500 : 100);
      if (value.length > max) {
        problems.push(`"${f.label}" must be at most ${max} characters.`);
        continue;
      }
      if (f.type === 'select' && f.options?.length && !f.options.includes(value)) {
        problems.push(`"${value}" is not a valid choice for "${f.label}".`);
        continue;
      }
      values[f.label] = value;
    }
    const colour = (input?.[COLOUR_KEY] ?? input?.Color ?? '').trim();
    if (colour) {
      if (product.colorOptions.includes(colour)) values[COLOUR_KEY] = colour;
      else problems.push(`"${colour}" is not an available colour for ${product.name}.`);
    }
    return { values, problems };
  }

  private toDto(c: PricedCart): QuoteDto {
    return {
      lines: c.lines.map((l) => ({
        productId: l.product.id,
        variantId: l.variant?.id ?? null,
        productName: l.product.name,
        variantName: l.variant?.name ?? null,
        image: l.product.images[0] ?? null,
        unitPrice: toRupees(l.unitPricePaise),
        listPrice: toRupees(l.listPricePaise),
        quantity: l.quantity,
        lineTotal: toRupees(l.lineTotalPaise),
        available: l.available,
        customization: l.customization,
      })),
      issues: c.issues,
      subtotal: toRupees(c.subtotalPaise),
      couponDiscount: toRupees(c.couponDiscountPaise),
      coupon: c.coupon ? { code: c.coupon.code!, title: c.coupon.title, percent: c.coupon.percent } : null,
      couponError: c.couponError,
      shipping: toRupees(c.shippingPaise),
      total: toRupees(c.totalPaise),
      freeShippingThreshold: toRupees(c.freeShippingThresholdPaise),
      amountToFreeShipping: toRupees(Math.max(0, c.freeShippingThresholdPaise - (c.subtotalPaise - c.couponDiscountPaise))),
      currency: 'INR',
    };
  }
}
