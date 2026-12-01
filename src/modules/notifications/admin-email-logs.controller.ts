import { Controller, Get, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { ApiEnvelope } from '../../common/decorators/api-envelope.decorator';
import { AdminOnly } from '../../common/decorators/auth.decorators';
import { Paginated } from '../../common/dto/pagination.dto';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import { EmailLogDto, EmailLogQueryDto } from './dto/email-log.dto';

@ApiTags('Admin · Email logs')
@Controller('admin/email-logs')
export class AdminEmailLogsController {
  constructor(private readonly prisma: PrismaService) {}

  @AdminOnly()
  @Get()
  @ApiOperation({ summary: 'List sent, simulated and failed emails' })
  @ApiEnvelope(EmailLogDto, { paginated: true })
  async list(@Query() q: EmailLogQueryDto): Promise<Paginated<EmailLogDto>> {
    const where = { ...(q.status ? { status: q.status } : {}), ...(q.relatedId ? { relatedId: q.relatedId } : {}) };
    const [items, total] = await Promise.all([
      this.prisma.emailLog.findMany({ where, orderBy: { createdAt: 'desc' }, skip: q.skip, take: q.limit }),
      this.prisma.emailLog.count({ where }),
    ]);
    return Paginated.of(items, total, q);
  }
}
