import { Body, Controller, Get, HttpCode, HttpStatus, Param, Patch, Post } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { AdminRole } from '@prisma/client';
import { ApiEnvelope } from '../../common/decorators/api-envelope.decorator';
import { AdminOnly } from '../../common/decorators/auth.decorators';
import { ClientIp, CurrentUser } from '../../common/decorators/current-user.decorator';
import { MessageDto } from '../../common/dto/envelope.dto';
import { Principal } from '../../common/types/principal';
import { AuditService } from '../../infrastructure/audit/audit.service';
import { AdminUsersService } from './admin-users.service';
import { AdminUserDto, ChangePasswordDto, CreateAdminUserDto, UpdateAdminUserDto } from './dto/admin-user.dto';

@ApiTags('Admin · Users')
@Controller('admin/users')
export class AdminUsersController {
  constructor(
    private readonly users: AdminUsersService,
    private readonly audit: AuditService,
  ) {}

  @AdminOnly(AdminRole.OWNER)
  @Get()
  @ApiOperation({ summary: 'Admin accounts' })
  @ApiEnvelope(AdminUserDto, { isArray: true })
  list(): Promise<AdminUserDto[]> {
    return this.users.list();
  }

  @AdminOnly(AdminRole.OWNER)
  @Post()
  @ApiOperation({ summary: 'Invite an admin with a role' })
  @ApiEnvelope(AdminUserDto, { status: HttpStatus.CREATED })
  async create(@Body() dto: CreateAdminUserDto, @CurrentUser() user: Principal, @ClientIp() ip: string): Promise<AdminUserDto> {
    const created = await this.users.create(dto);
    await this.audit.record(user, 'admin.create', 'admin_user', created.id, { email: dto.email, role: dto.role }, ip);
    return created;
  }

  @AdminOnly()
  @Post('me/password')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Change my password (signs out all my sessions)' })
  @ApiEnvelope(MessageDto)
  async changePassword(@Body() dto: ChangePasswordDto, @CurrentUser() user: Principal): Promise<MessageDto> {
    await this.users.changeOwnPassword(user.sub, dto);
    return { message: 'Password changed. Please log in again.' };
  }

  @AdminOnly(AdminRole.OWNER)
  @Patch(':id')
  @ApiOperation({ summary: 'Change name, role, active flag or password' })
  @ApiEnvelope(AdminUserDto)
  async update(@Param('id') id: string, @Body() dto: UpdateAdminUserDto, @CurrentUser() user: Principal, @ClientIp() ip: string): Promise<AdminUserDto> {
    const updated = await this.users.update(id, dto, user.sub);
    await this.audit.record(user, 'admin.update', 'admin_user', id, { ...dto, password: dto.password ? '***' : undefined }, ip);
    return updated;
  }
}
