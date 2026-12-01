import { Injectable, Logger } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { Principal } from '../../common/types/principal';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class AuditService {
  private readonly logger = new Logger(AuditService.name);

  constructor(private readonly prisma: PrismaService) {}

  async record(actor: Principal | undefined, action: string, entity: string, entityId?: string, data?: unknown, ip?: string): Promise<void> {
    try {
      await this.prisma.auditLog.create({
        data: {
          adminId: actor?.typ === 'admin' ? actor.sub : null,
          action,
          entity,
          entityId,
          data: data === undefined ? undefined : (JSON.parse(JSON.stringify(data)) as Prisma.InputJsonValue),
          ip,
        },
      });
    } catch (err) {
      this.logger.warn({ err, action, entity, entityId }, 'Failed to write audit log');
    }
  }
}
