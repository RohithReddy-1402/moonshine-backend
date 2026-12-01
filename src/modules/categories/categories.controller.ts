import { Body, Controller, Delete, Get, HttpStatus, Param, Patch, Post } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { AdminRole } from '@prisma/client';
import { ApiEnvelope } from '../../common/decorators/api-envelope.decorator';
import { AdminOnly, Public } from '../../common/decorators/auth.decorators';
import { ClientIp, CurrentUser } from '../../common/decorators/current-user.decorator';
import { MessageDto } from '../../common/dto/envelope.dto';
import { Principal } from '../../common/types/principal';
import { AuditService } from '../../infrastructure/audit/audit.service';
import { CategoriesService } from './categories.service';
import { CategoryDto, CreateCategoryDto, UpdateCategoryDto } from './dto/category.dto';

@ApiTags('Catalog')
@Controller('categories')
export class CategoriesController {
  constructor(private readonly categories: CategoriesService) {}

  @Public()
  @Get()
  @ApiOperation({ summary: 'Active categories with product counts' })
  @ApiEnvelope(CategoryDto, { isArray: true })
  list(): Promise<CategoryDto[]> {
    return this.categories.listPublic();
  }
}

@ApiTags('Admin · Categories')
@AdminOnly(AdminRole.OWNER, AdminRole.MANAGER)
@Controller('admin/categories')
export class AdminCategoriesController {
  constructor(
    private readonly categories: CategoriesService,
    private readonly audit: AuditService,
  ) {}

  @Get()
  @ApiOperation({ summary: 'All categories including inactive' })
  @ApiEnvelope(CategoryDto, { isArray: true })
  list(): Promise<CategoryDto[]> {
    return this.categories.listAdmin();
  }

  @Post()
  @ApiOperation({ summary: 'Create a category' })
  @ApiEnvelope(CategoryDto, { status: HttpStatus.CREATED })
  async create(@Body() dto: CreateCategoryDto, @CurrentUser() user: Principal, @ClientIp() ip: string): Promise<CategoryDto> {
    const c = await this.categories.create(dto);
    await this.audit.record(user, 'category.create', 'category', c.id, dto, ip);
    return c;
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Update a category (id or slug)' })
  @ApiEnvelope(CategoryDto)
  async update(@Param('id') id: string, @Body() dto: UpdateCategoryDto, @CurrentUser() user: Principal, @ClientIp() ip: string): Promise<CategoryDto> {
    const c = await this.categories.update(id, dto);
    await this.audit.record(user, 'category.update', 'category', c.id, dto, ip);
    return c;
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Delete an empty category' })
  @ApiEnvelope(MessageDto)
  async remove(@Param('id') id: string, @CurrentUser() user: Principal, @ClientIp() ip: string): Promise<MessageDto> {
    const c = await this.categories.remove(id);
    await this.audit.record(user, 'category.delete', 'category', c.id, { name: c.name }, ip);
    return { message: `Category "${c.name}" deleted.` };
  }
}
