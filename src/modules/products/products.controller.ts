import { Body, Controller, Delete, Get, HttpStatus, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { AdminRole } from '@prisma/client';
import { ApiEnvelope } from '../../common/decorators/api-envelope.decorator';
import { AdminOnly, Public } from '../../common/decorators/auth.decorators';
import { ClientIp, CurrentUser } from '../../common/decorators/current-user.decorator';
import { MessageDto } from '../../common/dto/envelope.dto';
import { Paginated } from '../../common/dto/pagination.dto';
import { Principal } from '../../common/types/principal';
import { AuditService } from '../../infrastructure/audit/audit.service';
import {
  AdminProductDto,
  AdminProductQueryDto,
  CreateProductDto,
  ProductDetailDto,
  ProductDto,
  ProductQueryDto,
  UpdateProductDto,
  UpdateStockDto,
} from './dto/product.dto';
import { ProductsService } from './products.service';

@ApiTags('Catalog')
@Controller('products')
export class ProductsController {
  constructor(private readonly products: ProductsService) {}

  @Public()
  @Get()
  @ApiOperation({ summary: 'Browse products with filters, sorting and pagination' })
  @ApiEnvelope(ProductDto, { paginated: true })
  list(@Query() q: ProductQueryDto): Promise<Paginated<ProductDto>> {
    return this.products.listPublic(q);
  }

  @Public()
  @Get(':idOrSlug')
  @ApiOperation({ summary: 'Product detail with related products and rating summary' })
  @ApiEnvelope(ProductDetailDto)
  detail(@Param('idOrSlug') idOrSlug: string): Promise<ProductDetailDto> {
    return this.products.detail(idOrSlug);
  }
}

@ApiTags('Admin · Products')
@Controller('admin/products')
export class AdminProductsController {
  constructor(
    private readonly products: ProductsService,
    private readonly audit: AuditService,
  ) {}

  @AdminOnly()
  @Get()
  @ApiOperation({ summary: 'All products including hidden' })
  @ApiEnvelope(AdminProductDto, { paginated: true })
  list(@Query() q: AdminProductQueryDto): Promise<Paginated<AdminProductDto>> {
    return this.products.listAdmin(q);
  }

  @AdminOnly()
  @Get(':id')
  @ApiOperation({ summary: 'One product' })
  @ApiEnvelope(AdminProductDto)
  get(@Param('id') id: string): Promise<AdminProductDto> {
    return this.products.getAdmin(id);
  }

  @AdminOnly(AdminRole.OWNER, AdminRole.MANAGER)
  @Post()
  @ApiOperation({ summary: 'Create a product' })
  @ApiEnvelope(AdminProductDto, { status: HttpStatus.CREATED })
  async create(@Body() dto: CreateProductDto, @CurrentUser() user: Principal, @ClientIp() ip: string): Promise<AdminProductDto> {
    const p = await this.products.create(dto);
    await this.audit.record(user, 'product.create', 'product', p.id, { name: p.name }, ip);
    return p;
  }

  @AdminOnly(AdminRole.OWNER, AdminRole.MANAGER)
  @Patch(':id')
  @ApiOperation({ summary: 'Update a product' })
  @ApiEnvelope(AdminProductDto)
  async update(@Param('id') id: string, @Body() dto: UpdateProductDto, @CurrentUser() user: Principal, @ClientIp() ip: string): Promise<AdminProductDto> {
    const p = await this.products.update(id, dto);
    await this.audit.record(user, 'product.update', 'product', p.id, dto, ip);
    return p;
  }

  @AdminOnly(AdminRole.OWNER, AdminRole.MANAGER, AdminRole.STAFF)
  @Patch(':id/stock')
  @ApiOperation({ summary: 'Set stock for a product or its variants' })
  @ApiEnvelope(AdminProductDto)
  async stock(@Param('id') id: string, @Body() dto: UpdateStockDto, @CurrentUser() user: Principal, @ClientIp() ip: string): Promise<AdminProductDto> {
    const p = await this.products.updateStock(id, dto);
    await this.audit.record(user, 'product.stock', 'product', p.id, dto, ip);
    return p;
  }

  @AdminOnly(AdminRole.OWNER, AdminRole.MANAGER)
  @Delete(':id')
  @ApiOperation({ summary: 'Delete a product (soft delete; past orders keep their snapshot)' })
  @ApiEnvelope(MessageDto)
  async remove(@Param('id') id: string, @CurrentUser() user: Principal, @ClientIp() ip: string): Promise<MessageDto> {
    const p = await this.products.softDelete(id);
    await this.audit.record(user, 'product.delete', 'product', id, p, ip);
    return { message: `Product "${p.name}" deleted.` };
  }
}
