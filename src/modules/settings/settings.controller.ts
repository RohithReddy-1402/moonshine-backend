import { Body, Controller, Get, Patch } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { AdminRole } from '@prisma/client';
import { ApiEnvelope } from '../../common/decorators/api-envelope.decorator';
import { AdminOnly, Public } from '../../common/decorators/auth.decorators';
import { ClientIp, CurrentUser } from '../../common/decorators/current-user.decorator';
import { Principal } from '../../common/types/principal';
import { AuditService } from '../../infrastructure/audit/audit.service';
import { StoreSettingsDto, UpdateSettingsDto } from './dto/settings.dto';
import { SettingsService } from './settings.service';

@ApiTags('Settings')
@Controller('settings')
export class SettingsController {
  constructor(private readonly settings: SettingsService) {}

  @Public()
  @Get()
  @ApiOperation({ summary: 'Public store settings (no secrets)' })
  @ApiEnvelope(StoreSettingsDto)
  get(): Promise<StoreSettingsDto> {
    return this.settings.get();
  }
}

@ApiTags('Admin · Settings')
@Controller('admin/settings')
export class AdminSettingsController {
  constructor(
    private readonly settings: SettingsService,
    private readonly audit: AuditService,
  ) {}

  @AdminOnly(AdminRole.OWNER, AdminRole.MANAGER)
  @Get()
  @ApiOperation({ summary: 'Read store settings' })
  @ApiEnvelope(StoreSettingsDto)
  get(): Promise<StoreSettingsDto> {
    return this.settings.get();
  }

  @AdminOnly(AdminRole.OWNER)
  @Patch()
  @ApiOperation({ summary: 'Update store settings' })
  @ApiEnvelope(StoreSettingsDto)
  async update(@Body() dto: UpdateSettingsDto, @CurrentUser() user: Principal, @ClientIp() ip: string): Promise<StoreSettingsDto> {
    const result = await this.settings.update(dto);
    await this.audit.record(user, 'settings.update', 'settings', '1', dto, ip);
    return result;
  }
}
