import { Injectable } from '@nestjs/common';
import { Prisma, ProductStatus } from '@prisma/client';
import { Paginated } from '../../common/dto/pagination.dto';
import { AppException } from '../../common/exceptions/app.exception';
import { toPaise } from '../../common/utils/money.util';
import { slugify } from '../../common/utils/text.util';
import { PrismaService, Tx } from '../../infrastructure/prisma/prisma.service';
import { PricingService } from '../discounts/pricing.service';
import {
  AdminProductDto,
  AdminProductQueryDto,
  CreateProductDto,
  ProductDetailDto,
  ProductDto,
  ProductQueryDto,
  RatingSummaryDto,
  UpdateProductDto,
  UpdateStockDto,
  VariantInputDto,
} from './dto/product.dto';
import { productInclude, toAdminProductDto, toProductDto } from './product.mapper';

const LOW_STOCK = 5;

@Injectable()
export class ProductsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly pricing: PricingService,
  ) {}

  async listPublic(q: ProductQueryDto): Promise<Paginated<ProductDto>> {
    const where = await this.buildWhere(q, { status: { not: 'hidden' } });
    const [rows, total] = await Promise.all([
      this.prisma.product.findMany({ where, include: productInclude, orderBy: this.orderBy(q.sort), skip: q.skip, take: q.limit }),
      this.prisma.product.count({ where }),
    ]);
    return Paginated.of(rows.map(toProductDto), total, q);
  }

  async listAdmin(q: AdminProductQueryDto): Promise<Paginated<AdminProductDto>> {
    const base: Prisma.ProductWhereInput = {
      ...(q.status ? { status: q.status } : {}),
      ...(q.lowStock ? { stock: { lte: LOW_STOCK } } : {}),
    };
    const where = await this.buildWhere(q, base);
    const [rows, total] = await Promise.all([
      this.prisma.product.findMany({ where, include: productInclude, orderBy: this.orderBy(q.sort), skip: q.skip, take: q.limit }),
      this.prisma.product.count({ where }),
    ]);
    return Paginated.of(rows.map(toAdminProductDto), total, q);
  }

  async detail(idOrSlug: string): Promise<ProductDetailDto> {
    const p = await this.prisma.product.findFirst({
      where: { OR: [{ id: idOrSlug }, { slug: idOrSlug }], deletedAt: null, status: { not: 'hidden' } },
      include: productInclude,
    });
    if (!p) throw AppException.notFound('Product', idOrSlug);
    const [related, ratingSummary] = await Promise.all([
      this.prisma.product.findMany({
        where: { categoryId: p.categoryId, id: { not: p.id }, deletedAt: null, status: 'active' },
        include: productInclude,
        orderBy: [{ isBestseller: 'desc' }, { createdAt: 'desc' }],
        take: 4,
      }),
      this.ratingSummary(p.id),
    ]);
    return { product: toProductDto(p), relatedProducts: related.map(toProductDto), ratingSummary };
  }

  async getAdmin(id: string): Promise<AdminProductDto> {
    return toAdminProductDto(await this.findOrFail(id));
  }

  async create(dto: CreateProductDto): Promise<AdminProductDto> {
    const category = await this.resolveCategory(dto.category);
    const slug = await this.uniqueSlug(dto.slug ?? slugify(dto.name));
    this.assertSalePrice(dto.price, dto.salePrice);
    const variants = dto.variants ?? [];
    variants.forEach((v) => this.assertSalePrice(v.price, v.salePrice));
    const stock = variants.length ? variants.reduce((s, v) => s + v.stock, 0) : (dto.stock ?? 0);
    const pricePaise = toPaise(dto.price);
    const salePricePaise = dto.salePrice ? toPaise(dto.salePrice) : null;

    const id = await this.prisma.$transaction(async (tx) => {
      const p = await tx.product.create({
        data: {
          ...this.scalarFields(dto),
          slug,
          name: dto.name,
          categoryId: category.id,
          pricePaise,
          salePricePaise,
          effectivePricePaise: salePricePaise ?? pricePaise,
          stock,
          status: this.autoStatus(dto.status ?? 'active', stock),
          variants: {
            create: variants.map((v, i) => ({
              name: v.name,
              sku: v.sku,
              pricePaise: toPaise(v.price),
              salePricePaise: v.salePrice ? toPaise(v.salePrice) : null,
              effectivePricePaise: v.salePrice ? toPaise(v.salePrice) : toPaise(v.price),
              stock: v.stock,
              sortOrder: i,
            })),
          },
        },
      });
      await this.pricing.recompute([p.id], tx);
      return p.id;
    });
    return this.getAdmin(id);
  }

  async update(id: string, dto: UpdateProductDto): Promise<AdminProductDto> {
    const existing = await this.findOrFail(id);
    const price = dto.price ?? existing.pricePaise / 100;
    const salePrice = dto.salePrice !== undefined ? dto.salePrice : existing.salePricePaise !== null ? existing.salePricePaise / 100 : null;
    this.assertSalePrice(price, salePrice);
    dto.variants?.forEach((v) => this.assertSalePrice(v.price, v.salePrice));

    await this.prisma.$transaction(async (tx) => {
      const data: Prisma.ProductUncheckedUpdateInput = { ...this.scalarFields(dto) };
      if (dto.name !== undefined) data.name = dto.name;
      if (dto.slug !== undefined && dto.slug !== existing.slug) data.slug = await this.uniqueSlug(dto.slug, existing.id);
      if (dto.category !== undefined) data.categoryId = (await this.resolveCategory(dto.category)).id;
      if (dto.price !== undefined) data.pricePaise = toPaise(dto.price);
      if (dto.salePrice !== undefined) data.salePricePaise = dto.salePrice ? toPaise(dto.salePrice) : null;

      let stock = dto.stock ?? existing.stock;
      if (dto.variants) {
        await this.syncVariants(tx, existing.id, dto.variants);
        if (dto.variants.length) stock = dto.variants.reduce((s, v) => s + v.stock, 0);
      } else if (existing.variants.length && dto.stock !== undefined) {
        throw AppException.badRequest('This product has variants; update variant stock instead.');
      }
      data.stock = stock;
      data.status = this.autoStatus(dto.status ?? existing.status, stock);
      await tx.product.update({ where: { id: existing.id }, data });
      await this.pricing.recompute([existing.id], tx);
    });
    return this.getAdmin(existing.id);
  }

  async updateStock(id: string, dto: UpdateStockDto): Promise<AdminProductDto> {
    const existing = await this.findOrFail(id);
    await this.prisma.$transaction(async (tx) => {
      let stock: number;
      if (existing.variants.length) {
        if (!dto.variants?.length) throw AppException.badRequest('Provide variant stock for products with variants.');
        for (const v of dto.variants) {
          const res = await tx.productVariant.updateMany({ where: { id: v.id, productId: existing.id }, data: { stock: v.stock } });
          if (!res.count) throw AppException.notFound('Variant', v.id);
        }
        const agg = await tx.productVariant.aggregate({ where: { productId: existing.id }, _sum: { stock: true } });
        stock = agg._sum.stock ?? 0;
      } else {
        if (dto.stock === undefined) throw AppException.badRequest('stock is required.');
        stock = dto.stock;
      }
      await tx.product.update({ where: { id: existing.id }, data: { stock, status: this.autoStatus(existing.status, stock) } });
    });
    return this.getAdmin(existing.id);
  }

  async softDelete(id: string): Promise<{ name: string }> {
    const p = await this.findOrFail(id);
    await this.prisma.product.update({
      where: { id: p.id },
      data: { deletedAt: new Date(), status: 'hidden', slug: `${p.slug}-deleted-${Date.now()}` },
    });
    return { name: p.name };
  }

  async ratingSummary(productId: string): Promise<RatingSummaryDto> {
    const groups = await this.prisma.review.groupBy({ by: ['rating'], where: { productId, status: 'approved' }, _count: { _all: true } });
    const distribution: Record<string, number> = { '5': 0, '4': 0, '3': 0, '2': 0, '1': 0 };
    let count = 0;
    let sum = 0;
    for (const g of groups) {
      distribution[String(g.rating)] = g._count._all;
      count += g._count._all;
      sum += g.rating * g._count._all;
    }
    return { average: count ? Math.round((sum / count) * 10) / 10 : null, count, distribution };
  }

  autoStatus(requested: ProductStatus, stock: number): ProductStatus {
    if (requested === 'hidden') return 'hidden';
    if (stock <= 0) return 'out_of_stock';
    return 'active';
  }

  private async findOrFail(id: string) {
    const p = await this.prisma.product.findFirst({ where: { OR: [{ id }, { slug: id }], deletedAt: null }, include: productInclude });
    if (!p) throw AppException.notFound('Product', id);
    return p;
  }

  private async buildWhere(q: ProductQueryDto, base: Prisma.ProductWhereInput): Promise<Prisma.ProductWhereInput> {
    const and: Prisma.ProductWhereInput[] = [{ deletedAt: null }, base];
    if (q.category) {
      const c = q.category.toLowerCase();
      if (c === 'new-arrivals') and.push({ isNewArrival: true });
      else if (c === 'sale') and.push({ effectivePricePaise: { lt: this.prisma.product.fields.pricePaise } });
      else {
        const cat = await this.prisma.category.findFirst({ where: { OR: [{ id: q.category }, { slug: c }] }, select: { id: true } });
        and.push({ categoryId: cat?.id ?? '__none__' });
      }
    }
    if (q.search) {
      and.push({
        OR: [
          { name: { contains: q.search, mode: 'insensitive' } },
          { description: { contains: q.search, mode: 'insensitive' } },
          { tags: { has: q.search } },
          { subcategory: { contains: q.search, mode: 'insensitive' } },
        ],
      });
    }
    if (q.tag) and.push({ tags: { has: q.tag } });
    if (q.featured) and.push({ isFeatured: true });
    if (q.bestseller) and.push({ isBestseller: true });
    if (q.newArrival) and.push({ isNewArrival: true });
    if (q.sale) and.push({ effectivePricePaise: { lt: this.prisma.product.fields.pricePaise } });
    if (q.minPrice !== undefined) and.push({ effectivePricePaise: { gte: toPaise(q.minPrice) } });
    if (q.maxPrice !== undefined) and.push({ effectivePricePaise: { lte: toPaise(q.maxPrice) } });
    return { AND: and };
  }

  private orderBy(sort?: ProductQueryDto['sort']): Prisma.ProductOrderByWithRelationInput[] {
    switch (sort) {
      case 'price-low':
        return [{ effectivePricePaise: 'asc' }, { id: 'asc' }];
      case 'price-high':
        return [{ effectivePricePaise: 'desc' }, { id: 'asc' }];
      case 'name-az':
        return [{ name: 'asc' }];
      case 'name-za':
        return [{ name: 'desc' }];
      case 'rating':
        return [{ ratingAvg: { sort: 'desc', nulls: 'last' } }, { reviewCount: 'desc' }];
      case 'popular':
        return [{ isBestseller: 'desc' }, { reviewCount: 'desc' }, { createdAt: 'desc' }];
      default:
        return [{ createdAt: 'desc' }, { id: 'asc' }];
    }
  }

  private scalarFields(dto: UpdateProductDto) {
    const keys = [
      'subcategory', 'description', 'images', 'dimensions', 'weight', 'materials', 'fragranceInfo', 'colorOptions',
      'careInstructions', 'shippingInfo', 'tags', 'isFeatured', 'isBestseller', 'isNewArrival',
    ] as const;
    const out: Record<string, unknown> = {};
    for (const k of keys) if (dto[k] !== undefined) out[k] = dto[k];
    if (dto.customizationFields !== undefined) {
      out.customizationFields = dto.customizationFields as unknown as Prisma.InputJsonValue;
    }
    return out;
  }

  private async syncVariants(tx: Tx, productId: string, variants: VariantInputDto[]): Promise<void> {
    const keepIds = variants.filter((v) => v.id).map((v) => v.id!);
    await tx.productVariant.deleteMany({ where: { productId, id: { notIn: keepIds } } });
    for (const [i, v] of variants.entries()) {
      const data = {
        name: v.name,
        sku: v.sku ?? null,
        pricePaise: toPaise(v.price),
        salePricePaise: v.salePrice ? toPaise(v.salePrice) : null,
        effectivePricePaise: v.salePrice ? toPaise(v.salePrice) : toPaise(v.price),
        stock: v.stock,
        sortOrder: i,
      };
      if (v.id) {
        const res = await tx.productVariant.updateMany({ where: { id: v.id, productId }, data });
        if (!res.count) throw AppException.notFound('Variant', v.id);
      } else {
        await tx.productVariant.create({ data: { ...data, productId } });
      }
    }
  }

  private assertSalePrice(price: number, salePrice?: number | null): void {
    if (salePrice !== undefined && salePrice !== null && salePrice > 0 && salePrice >= price) {
      throw AppException.badRequest('Sale price must be lower than the price.', [{ field: 'salePrice', message: 'must be lower than price' }]);
    }
  }

  private async resolveCategory(idOrSlug: string) {
    const c = await this.prisma.category.findFirst({ where: { OR: [{ id: idOrSlug }, { slug: idOrSlug }] } });
    if (!c) throw AppException.badRequest(`Category "${idOrSlug}" does not exist.`, [{ field: 'category', message: 'unknown category' }]);
    return c;
  }

  private async uniqueSlug(base: string, excludeId?: string): Promise<string> {
    let slug = base || 'product';
    for (let i = 2; ; i++) {
      const clash = await this.prisma.product.findFirst({ where: { slug, ...(excludeId ? { id: { not: excludeId } } : {}) }, select: { id: true } });
      if (!clash) return slug;
      slug = `${base}-${i}`;
    }
  }
}
