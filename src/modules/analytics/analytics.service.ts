import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { toRupees } from '../../common/utils/money.util';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import { adminOrderInclude, toAdminOrderDto } from '../orders/order.mapper';
import { productInclude, toAdminProductDto } from '../products/product.mapper';
import { AnalyticsOverviewDto, AnalyticsQueryDto } from './dto/analytics.dto';

@Injectable()
export class AnalyticsService {
  constructor(private readonly prisma: PrismaService) {}

  async overview(q: AnalyticsQueryDto): Promise<AnalyticsOverviewDto> {
    const to = q.to ?? new Date();
    const from = q.from ?? new Date(to.getTime() - 30 * 86_400_000);
    const range: Prisma.OrderWhereInput = q.from || q.to ? { createdAt: { gte: from, lte: to } } : {};
    const live = { deletedAt: null };

    const [statusGroups, revenue, paidOnline, totalProducts, lowStock, outOfStock, onSale, reviewAgg, pendingReviews, unread, customers, byCategory, daily, lowStockProducts, recentOrders] =
      await Promise.all([
        this.prisma.order.groupBy({ by: ['status'], where: range, _count: { _all: true } }),
        this.prisma.order.aggregate({ where: { ...range, status: { not: 'Cancelled' } }, _sum: { totalPaise: true }, _count: { _all: true } }),
        this.prisma.order.count({ where: { ...range, paymentStatus: 'PAID' } }),
        this.prisma.product.count({ where: live }),
        this.prisma.product.count({ where: { ...live, stock: { gt: 0, lte: 5 } } }),
        this.prisma.product.count({ where: { ...live, OR: [{ stock: 0 }, { status: 'out_of_stock' }] } }),
        this.prisma.product.count({ where: { ...live, effectivePricePaise: { lt: this.prisma.product.fields.pricePaise } } }),
        this.prisma.review.aggregate({ where: { status: 'approved' }, _avg: { rating: true }, _count: { _all: true } }),
        this.prisma.review.count({ where: { status: 'pending' } }),
        this.prisma.contactMessage.count({ where: { status: 'unread' } }),
        this.prisma.customer.count(),
        this.prisma.$queryRaw<{ slug: string; name: string; units: bigint; revenue: bigint }[]>`
          SELECT c.slug, c.name, SUM(oi.quantity)::bigint AS units, SUM(oi.unit_price_paise * oi.quantity)::bigint AS revenue
          FROM order_items oi
          JOIN orders o ON o.id = oi.order_id
          JOIN products p ON p.id = oi.product_id
          JOIN categories c ON c.id = p.category_id
          WHERE o.status <> 'Cancelled' AND o.created_at BETWEEN ${from} AND ${to}
          GROUP BY c.slug, c.name
          ORDER BY revenue DESC`,
        this.prisma.$queryRaw<{ day: Date; orders: bigint; revenue: bigint }[]>`
          SELECT date_trunc('day', created_at) AS day, COUNT(*)::bigint AS orders, COALESCE(SUM(total_paise), 0)::bigint AS revenue
          FROM orders
          WHERE status <> 'Cancelled' AND created_at BETWEEN ${from} AND ${to}
          GROUP BY 1 ORDER BY 1`,
        this.prisma.product.findMany({ where: { ...live, stock: { lte: 5 } }, include: productInclude, orderBy: { stock: 'asc' }, take: 10 }),
        this.prisma.order.findMany({ include: adminOrderInclude, orderBy: { createdAt: 'desc' }, take: 6 }),
      ]);

    const count = (s: string[]) => statusGroups.filter((g) => s.includes(g.status)).reduce((n, g) => n + g._count._all, 0);
    const nonCancelled = revenue._count._all;
    const revenuePaise = revenue._sum.totalPaise ?? 0;

    return {
      metrics: {
        totalOrders: count(['New', 'Contacted', 'Confirmed', 'Preparing', 'Ready', 'Shipped', 'Delivered', 'Cancelled']),
        newOrders: count(['New']),
        pendingOrders: count(['Contacted', 'Confirmed', 'Preparing', 'Ready']),
        completedOrders: count(['Shipped', 'Delivered']),
        cancelledOrders: count(['Cancelled']),
        paidOnlineOrders: paidOnline,
        totalRevenue: toRupees(revenuePaise),
        avgOrderValue: nonCancelled ? toRupees(Math.round(revenuePaise / nonCancelled)) : 0,
        totalProducts,
        lowStockCount: lowStock,
        outOfStockCount: outOfStock,
        productsOnSaleCount: onSale,
        totalReviews: reviewAgg._count._all,
        pendingReviews,
        avgRating: reviewAgg._avg.rating ? Math.round(reviewAgg._avg.rating * 10) / 10 : null,
        unreadMessages: unread,
        totalCustomers: customers,
      },
      salesByCategory: byCategory.map((r) => ({ category: r.slug, categoryName: r.name, units: Number(r.units), revenue: toRupees(Number(r.revenue)) })),
      dailySales: daily.map((r) => ({ date: r.day.toISOString().slice(0, 10), orders: Number(r.orders), revenue: toRupees(Number(r.revenue)) })),
      lowStockProducts: lowStockProducts.map(toAdminProductDto),
      recentOrders: recentOrders.map(toAdminOrderDto),
    };
  }
}
