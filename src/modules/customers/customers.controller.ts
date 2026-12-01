import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { AdminRole } from '@prisma/client';
import { ApiEnvelope } from '../../common/decorators/api-envelope.decorator';
import { AdminOnly, CustomerOnly } from '../../common/decorators/auth.decorators';
import { ClientIp, CurrentUser } from '../../common/decorators/current-user.decorator';
import { MessageDto } from '../../common/dto/envelope.dto';
import { Paginated } from '../../common/dto/pagination.dto';
import { Principal } from '../../common/types/principal';
import { AuditService } from '../../infrastructure/audit/audit.service';
import { CustomersService } from './customers.service';
import {
  AddressDto,
  AdminCustomerDto,
  AdminCustomerQueryDto,
  CreateAddressDto,
  CustomerDto,
  UpdateAddressDto,
  UpdateMeDto,
} from './dto/customer.dto';

@ApiTags('Customer')
@CustomerOnly()
@Controller('me')
export class MeController {
  constructor(private readonly customers: CustomersService) {}

  @Get()
  @ApiOperation({ summary: 'My profile with saved addresses' })
  @ApiEnvelope(CustomerDto)
  me(@CurrentUser() user: Principal): Promise<CustomerDto> {
    return this.customers.getMe(user.sub);
  }

  @Patch()
  @ApiOperation({ summary: 'Update my name' })
  @ApiEnvelope(CustomerDto)
  update(@CurrentUser() user: Principal, @Body() dto: UpdateMeDto): Promise<CustomerDto> {
    return this.customers.updateMe(user.sub, dto);
  }

  @Get('addresses')
  @ApiOperation({ summary: 'My saved addresses' })
  @ApiEnvelope(AddressDto, { isArray: true })
  addresses(@CurrentUser() user: Principal): Promise<AddressDto[]> {
    return this.customers.listAddresses(user.sub);
  }

  @Post('addresses')
  @ApiOperation({ summary: 'Save an address' })
  @ApiEnvelope(AddressDto, { status: HttpStatus.CREATED })
  addAddress(@CurrentUser() user: Principal, @Body() dto: CreateAddressDto): Promise<AddressDto> {
    return this.customers.addAddress(user.sub, dto);
  }

  @Patch('addresses/:id')
  @ApiOperation({ summary: 'Update a saved address' })
  @ApiEnvelope(AddressDto)
  updateAddress(@CurrentUser() user: Principal, @Param('id') id: string, @Body() dto: UpdateAddressDto): Promise<AddressDto> {
    return this.customers.updateAddress(user.sub, id, dto);
  }

  @Delete('addresses/:id')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Delete a saved address' })
  @ApiEnvelope(MessageDto)
  async deleteAddress(@CurrentUser() user: Principal, @Param('id') id: string): Promise<MessageDto> {
    await this.customers.deleteAddress(user.sub, id);
    return { message: 'Address deleted.' };
  }
}

@ApiTags('Admin · Customers')
@Controller('admin/customers')
export class AdminCustomersController {
  constructor(
    private readonly customers: CustomersService,
    private readonly audit: AuditService,
  ) {}

  @AdminOnly(AdminRole.OWNER, AdminRole.MANAGER)
  @Get()
  @ApiOperation({ summary: 'Customers with order count and total spend' })
  @ApiEnvelope(AdminCustomerDto, { paginated: true })
  list(@Query() q: AdminCustomerQueryDto): Promise<Paginated<AdminCustomerDto>> {
    return this.customers.adminList(q);
  }

  @AdminOnly(AdminRole.OWNER)
  @Delete(':id')
  @ApiOperation({ summary: 'Delete a customer account (orders are kept)' })
  @ApiEnvelope(MessageDto)
  async remove(@Param('id') id: string, @CurrentUser() user: Principal, @ClientIp() ip: string): Promise<MessageDto> {
    const c = await this.customers.adminDelete(id);
    await this.audit.record(user, 'customer.delete', 'customer', id, { name: c.name }, ip);
    return { message: `Customer "${c.name}" removed.` };
  }
}
