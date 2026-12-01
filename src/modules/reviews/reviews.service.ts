import { Injectable } from '@nestjs/common';
import { Prisma, Product, Review } from '@prisma/client';
import { Paginated } from '../../common/dto/pagination.dto';
import { AppException } from '../../common/exceptions/app.exception';
import { Principal } from '../../common/types/principal';
import { isEmail, normalizeEmail, normalizePhone } from '../../common/utils/text.util';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import { ProductsService } from '../products/products.service';
import {
  AdminReviewDto,
  AdminReviewQueryDto,
  CreateReviewDto,
  CreateReviewResponseDto,
  ModerateReviewDto,
  ReviewDto,
  ReviewQueryDto,
} from './dto/review.dto';

type ReviewWithProduct = Review & { product: Pick<Product, 'name' | 'slug'> };
const include = { product: { select: { name: true, slug: true } } };

@Injectable()
export class ReviewsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly products: ProductsService,
  ) {}

  async listPublic(q: ReviewQueryDto): Promise<Paginated<ReviewDto>> {
    const productId = q.productId ? await this.resolveProductId(q.productId) : undefined;
    const where: Prisma.ReviewWhereInput = { status: 'approved', ...(productId ? { productId } : {}), ...(q.featured ? { isFeatured: true } : {}) };
    const [rows, total, ratingSummary] = await Promise.all([
      this.prisma.review.findMany({ where, include, orderBy: [{ isFeatured: 'desc' }, { createdAt: 'desc' }], skip: q.skip, take: q.limit }),
      this.prisma.review.count({ where }),
      productId ? this.products.ratingSummary(productId) : this.globalSummary(),
    ]);
    return Paginated.of(rows.map(toDto), total, q, { ratingSummary });
  }

  async create(dto: CreateReviewDto, user?: Principal): Promise<CreateReviewResponseDto> {
    const product = await this.prisma.product.findFirst({ where: { OR: [{ id: dto.productId }, { slug: dto.productId }], deletedAt: null } });
    if (!product) throw AppException.notFound('Product', dto.productId);

    const customerId = user?.typ === 'customer' ? user.sub : null;
    let verifiedOrderId: string | null = null;
    if (dto.orderId) {
      const order = await this.prisma.order.findFirst({
        where: { id: dto.orderId, items: { some: { productId: product.id } }, status: { not: 'Cancelled' } },
      });
      if (order && this.ownsOrder(order, customerId, dto.contact ?? dto.customerEmail)) verifiedOrderId = order.id;
    }

    if (dto.customerEmail) {
      const dup = await this.prisma.review.findFirst({ where: { productId: product.id, customerEmail: dto.customerEmail } });
      if (dup) throw AppException.conflict('You have already reviewed this product.');
    }

    try {
      const review = await this.prisma.review.create({
        data: {
          productId: product.id,
          orderId: verifiedOrderId,
          customerId,
          customerName: dto.customerName,
          customerEmail: dto.customerEmail ?? null,
          rating: dto.rating,
          comment: dto.comment,
          images: dto.images ?? [],
          verifiedPurchase: Boolean(verifiedOrderId),
        },
        include,
      });
      return {
        review: toDto(review),
        message: verifiedOrderId
          ? 'Thank you! Your verified review will appear after a quick moderation check.'
          : 'Thank you! Your review will appear after moderation.',
      };
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
        throw AppException.conflict('This order already has a review for this product.');
      }
      throw err;
    }
  }

  async adminList(q: AdminReviewQueryDto): Promise<Paginated<AdminReviewDto>> {
    const productId = q.productId ? await this.resolveProductId(q.productId) : undefined;
    const where: Prisma.ReviewWhereInput = {
      ...(q.status ? { status: q.status } : {}),
      ...(productId ? { productId } : {}),
      ...(q.featured ? { isFeatured: true } : {}),
      ...(q.search
        ? {
            OR: [
              { customerName: { contains: q.search, mode: 'insensitive' } },
              { comment: { contains: q.search, mode: 'insensitive' } },
              { customerEmail: { contains: q.search, mode: 'insensitive' } },
            ],
          }
        : {}),
    };
    const [rows, total, counts] = await Promise.all([
      this.prisma.review.findMany({ where, include, orderBy: { createdAt: 'desc' }, skip: q.skip, take: q.limit }),
      this.prisma.review.count({ where }),
      this.prisma.review.groupBy({ by: ['status'], _count: { _all: true } }),
    ]);
    return Paginated.of(rows.map(toAdminDto), total, q, { statusCounts: Object.fromEntries(counts.map((c) => [c.status, c._count._all])) });
  }

  async moderate(id: string, dto: ModerateReviewDto): Promise<AdminReviewDto> {
    const existing = await this.prisma.review.findUnique({ where: { id } });
    if (!existing) throw AppException.notFound('Review', id);
    const review = await this.prisma.review.update({ where: { id }, data: dto, include });
    await this.recomputeRating(review.productId);
    return toAdminDto(review);
  }

  async remove(id: string): Promise<void> {
    const review = await this.prisma.review.findUnique({ where: { id } });
    if (!review) throw AppException.notFound('Review', id);
    await this.prisma.review.delete({ where: { id } });
    await this.recomputeRating(review.productId);
  }

  async recomputeRating(productId: string): Promise<void> {
    const agg = await this.prisma.review.aggregate({ where: { productId, status: 'approved' }, _avg: { rating: true }, _count: { _all: true } });
    await this.prisma.product.update({
      where: { id: productId },
      data: { ratingAvg: agg._avg.rating ? Math.round(agg._avg.rating * 10) / 10 : null, reviewCount: agg._count._all },
    });
  }

  private ownsOrder(order: { customerId: string | null; email: string; phone: string }, customerId: string | null, contact?: string): boolean {
    if (customerId && order.customerId === customerId) return true;
    if (!contact) return false;
    return isEmail(contact) ? order.email === normalizeEmail(contact) : order.phone === normalizePhone(contact);
  }

  private async resolveProductId(idOrSlug: string): Promise<string> {
    const p = await this.prisma.product.findFirst({ where: { OR: [{ id: idOrSlug }, { slug: idOrSlug }] }, select: { id: true } });
    return p?.id ?? '__none__';
  }

  private async globalSummary() {
    const groups = await this.prisma.review.groupBy({ by: ['rating'], where: { status: 'approved' }, _count: { _all: true } });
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
}

function toDto(r: ReviewWithProduct): ReviewDto {
  return {
    id: r.id,
    productId: r.productId,
    productName: r.product.name,
    productSlug: r.product.slug,
    customerName: r.customerName,
    rating: r.rating,
    comment: r.comment,
    images: r.images,
    verifiedPurchase: r.verifiedPurchase,
    isFeatured: r.isFeatured,
    createdAt: r.createdAt,
  };
}

function toAdminDto(r: ReviewWithProduct): AdminReviewDto {
  return { ...toDto(r), orderId: r.orderId, customerEmail: r.customerEmail, status: r.status };
}
