import { Type } from 'class-transformer';
import { IsDate, IsOptional } from 'class-validator';
import { AdminProductDto } from '../../products/dto/product.dto';
import { AdminOrderDto } from '../../orders/dto/order.dto';

export class AnalyticsQueryDto {
  @IsOptional()
  @Type(() => Date)
  @IsDate()
  from?: Date;

  @IsOptional()
  @Type(() => Date)
  @IsDate()
  to?: Date;
}

export class MetricsDto {
  totalOrders: number;
  newOrders: number;
  pendingOrders: number;
  completedOrders: number;
  cancelledOrders: number;
  paidOnlineOrders: number;
  totalRevenue: number;
  avgOrderValue: number;
  totalProducts: number;
  lowStockCount: number;
  outOfStockCount: number;
  productsOnSaleCount: number;
  totalReviews: number;
  pendingReviews: number;
  avgRating: number | null;
  unreadMessages: number;
  totalCustomers: number;
}

export class CategorySalesDto {
  category: string;
  categoryName: string;
  units: number;
  revenue: number;
}

export class DailySalesDto {
  date: string;
  orders: number;
  revenue: number;
}

export class AnalyticsOverviewDto {
  metrics: MetricsDto;
  salesByCategory: CategorySalesDto[];
  dailySales: DailySalesDto[];
  lowStockProducts: AdminProductDto[];
  recentOrders: AdminOrderDto[];
}
