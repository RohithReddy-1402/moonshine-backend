import { Controller, Get, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { AdminRole } from '@prisma/client';
import { ApiEnvelope } from '../../common/decorators/api-envelope.decorator';
import { AdminOnly } from '../../common/decorators/auth.decorators';
import { AnalyticsService } from './analytics.service';
import { AnalyticsOverviewDto, AnalyticsQueryDto } from './dto/analytics.dto';

@ApiTags('Admin · Analytics')
@AdminOnly(AdminRole.OWNER, AdminRole.MANAGER)
@Controller('admin/analytics')
export class AnalyticsController {
  constructor(private readonly analytics: AnalyticsService) {}

  @Get('overview')
  @ApiOperation({ summary: 'Dashboard KPIs, sales by category, daily sales (default last 30 days)' })
  @ApiEnvelope(AnalyticsOverviewDto)
  overview(@Query() q: AnalyticsQueryDto): Promise<AnalyticsOverviewDto> {
    return this.analytics.overview(q);
  }
}
