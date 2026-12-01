import { Body, Controller, Delete, Get, HttpStatus, Param, Patch, Post } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { AdminRole } from '@prisma/client';
import { ApiEnvelope } from '../../common/decorators/api-envelope.decorator';
import { AdminOnly } from '../../common/decorators/auth.decorators';
import { ClientIp, CurrentUser } from '../../common/decorators/current-user.decorator';
import { MessageDto } from '../../common/dto/envelope.dto';
import { Principal } from '../../common/types/principal';
import { AuditService } from '../../infrastructure/audit/audit.service';
import { DiscountsService } from './discounts.service';
import { CreateDiscountDto, DiscountDto, UpdateDiscountDto } from './dto/discount.dto';

class DiscountMutationDto {
  discount: DiscountDto;
  affectedProducts: number;
}

@ApiTags('Admin · Discounts')
@AdminOnly(AdminRole.OWNER, AdminRole.MANAGER)
@Controller('admin/discounts')
export class AdminDiscountsController {
  constructor(
    private readonly discounts: DiscountsService,
    private readonly audit: AuditService,
  ) {}

  @Get()
  @ApiOperation({ summary: 'All automatic sales and coupon codes' })
  @ApiEnvelope(DiscountDto, { isArray: true })
  list(): Promise<DiscountDto[]> {
    return this.discounts.list();
  }

  @Post()
  @ApiOperation({ summary: 'Create an automatic sale (no code) or a coupon (with code)' })
  @ApiEnvelope(DiscountMutationDto, { status: HttpStatus.CREATED })
  async create(@Body() dto: CreateDiscountDto, @CurrentUser() user: Principal, @ClientIp() ip: string): Promise<DiscountMutationDto> {
    const result = await this.discounts.create(dto);
    await this.audit.record(user, 'discount.create', 'discount', result.discount.id, dto, ip);
    return result;
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Update a discount' })
  @ApiEnvelope(DiscountMutationDto)
  async update(@Param('id') id: string, @Body() dto: UpdateDiscountDto, @CurrentUser() user: Principal, @ClientIp() ip: string): Promise<DiscountMutationDto> {
    const result = await this.discounts.update(id, dto);
    await this.audit.record(user, 'discount.update', 'discount', id, dto, ip);
    return result;
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Delete a discount' })
  @ApiEnvelope(MessageDto)
  async remove(@Param('id') id: string, @CurrentUser() user: Principal, @ClientIp() ip: string): Promise<MessageDto> {
    const d = await this.discounts.remove(id);
    await this.audit.record(user, 'discount.delete', 'discount', id, { title: d.title }, ip);
    return { message: `Discount "${d.title}" deleted.` };
  }
}
