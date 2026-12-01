import { Body, Controller, Delete, Get, HttpStatus, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiOperation, ApiProperty, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { AdminRole, OrderStatus } from '@prisma/client';
import { ApiEnvelope } from '../../common/decorators/api-envelope.decorator';
import { AdminOnly, CustomerOnly, OptionalAuth, Public } from '../../common/decorators/auth.decorators';
import { ClientIp, CurrentUser } from '../../common/decorators/current-user.decorator';
import { MessageDto } from '../../common/dto/envelope.dto';
import { Paginated, PaginationQueryDto } from '../../common/dto/pagination.dto';
import { Principal } from '../../common/types/principal';
import { AuditService } from '../../infrastructure/audit/audit.service';
import {
  AdminOrderDto,
  AdminOrderQueryDto,
  CreateOrderDto,
  CreateOrderResponseDto,
  OrderDto,
  TrackedOrderDto,
  TrackOrderQueryDto,
  UpdateOrderDto,
} from './dto/order.dto';
import { OrdersService } from './orders.service';

class AdminOrderDetailDto extends AdminOrderDto {
  @ApiProperty({ enum: OrderStatus, isArray: true })
  allowedNextStatuses: OrderStatus[];
}

@ApiTags('Orders')
@Controller('orders')
export class OrdersController {
  constructor(private readonly orders: OrdersService) {}

  @Public()
  @OptionalAuth()
  @Post()
  @Throttle({ default: { limit: 5, ttl: 600_000 } })
  @ApiOperation({ summary: 'Place an order (guest or signed-in customer); RAZORPAY also returns checkout data' })
  @ApiEnvelope(CreateOrderResponseDto, { status: HttpStatus.CREATED })
  create(@Body() dto: CreateOrderDto, @CurrentUser() user?: Principal): Promise<CreateOrderResponseDto> {
    return this.orders.create(dto, user);
  }

  @Public()
  @Get('track')
  @Throttle({ default: { limit: 20, ttl: 600_000 } })
  @ApiOperation({ summary: 'Track an order with its ID and the phone or email used at checkout' })
  @ApiEnvelope(TrackedOrderDto)
  track(@Query() q: TrackOrderQueryDto): Promise<TrackedOrderDto> {
    return this.orders.track(q.orderId, q.contact);
  }
}

@ApiTags('Customer')
@CustomerOnly()
@Controller('me/orders')
export class MyOrdersController {
  constructor(private readonly orders: OrdersService) {}

  @Get()
  @ApiOperation({ summary: 'My orders, newest first' })
  @ApiEnvelope(OrderDto, { paginated: true })
  list(@CurrentUser() user: Principal, @Query() q: PaginationQueryDto): Promise<Paginated<OrderDto>> {
    return this.orders.listForCustomer(user.sub, q);
  }

  @Get(':id')
  @ApiOperation({ summary: 'One of my orders' })
  @ApiEnvelope(OrderDto)
  get(@CurrentUser() user: Principal, @Param('id') id: string): Promise<OrderDto> {
    return this.orders.getForCustomer(user.sub, id);
  }
}

@ApiTags('Admin · Orders')
@Controller('admin/orders')
export class AdminOrdersController {
  constructor(
    private readonly orders: OrdersService,
    private readonly audit: AuditService,
  ) {}

  @AdminOnly()
  @Get()
  @ApiOperation({ summary: 'Orders with filters; meta.statusCounts feeds the status tabs' })
  @ApiEnvelope(AdminOrderDto, { paginated: true })
  list(@Query() q: AdminOrderQueryDto): Promise<Paginated<AdminOrderDto>> {
    return this.orders.adminList(q);
  }

  @AdminOnly()
  @Get(':id')
  @ApiOperation({ summary: 'Order detail with payments and the statuses it can move to' })
  @ApiEnvelope(AdminOrderDetailDto)
  get(@Param('id') id: string): Promise<AdminOrderDetailDto> {
    return this.orders.adminGet(id);
  }

  @AdminOnly()
  @Patch(':id')
  @ApiOperation({ summary: 'Change status (emails the customer) and/or internal notes' })
  @ApiEnvelope(AdminOrderDto)
  async update(@Param('id') id: string, @Body() dto: UpdateOrderDto, @CurrentUser() user: Principal, @ClientIp() ip: string): Promise<AdminOrderDto> {
    const order = await this.orders.adminUpdate(id, dto, user);
    await this.audit.record(user, 'order.update', 'order', order.id, dto, ip);
    return order;
  }

  @AdminOnly(AdminRole.OWNER)
  @Delete(':id')
  @ApiOperation({ summary: 'Permanently delete an order' })
  @ApiEnvelope(MessageDto)
  async remove(@Param('id') id: string, @CurrentUser() user: Principal, @ClientIp() ip: string): Promise<MessageDto> {
    const orderId = await this.orders.adminDelete(id);
    await this.audit.record(user, 'order.delete', 'order', orderId, undefined, ip);
    return { message: `Order ${orderId} has been permanently deleted.` };
  }
}
