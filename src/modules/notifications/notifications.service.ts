import { InjectQueue } from '@nestjs/bullmq';
import { Injectable, Logger } from '@nestjs/common';
import { Order, OrderStatus } from '@prisma/client';
import { Queue } from 'bullmq';
import { AppConfig } from '../../config/app-config.service';
import { MailService } from '../../infrastructure/mail/mail.service';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import { JOBS, QUEUES } from '../../infrastructure/queue/queues';
import { SettingsService } from '../settings/settings.service';
import { EmailTemplatesService } from './email-templates.service';
import { EmailTemplate, SendEmailJob } from './notification.types';

@Injectable()
export class NotificationsService {
  private readonly logger = new Logger(NotificationsService.name);

  constructor(
    @InjectQueue(QUEUES.NOTIFICATIONS) private readonly queue: Queue<SendEmailJob>,
    private readonly prisma: PrismaService,
    private readonly settings: SettingsService,
    private readonly templates: EmailTemplatesService,
    private readonly mail: MailService,
    private readonly config: AppConfig,
  ) {}

  async orderPlaced(order: Pick<Order, 'id' | 'email'>): Promise<void> {
    await Promise.all([
      this.enqueue('order-placed-owner', await this.ownerEmail(), 'order', order.id, { orderId: order.id }),
      this.enqueue('order-receipt-customer', order.email, 'order', order.id, { orderId: order.id }),
    ]);
  }

  async orderStatusChanged(order: Pick<Order, 'id' | 'email'>, status: OrderStatus, note?: string): Promise<void> {
    await this.enqueue('order-status-customer', order.email, 'order', order.id, { orderId: order.id, status, note });
  }

  async contactReceived(message: { id: string; email: string }): Promise<void> {
    await Promise.all([
      this.enqueue('contact-owner', await this.ownerEmail(), 'message', message.id, { messageId: message.id }),
      this.enqueue('contact-auto-reply', message.email, 'message', message.id, { messageId: message.id }),
    ]);
  }

  async sendOtpEmail(to: string, code: string, ttlSeconds: number): Promise<void> {
    const s = await this.settings.getRaw();
    const rendered = this.templates.renderOtp(s, code, Math.ceil(ttlSeconds / 60));
    const log = await this.prisma.emailLog.create({ data: { template: 'otp-code', to, subject: 'Login code', relatedType: 'otp' } });
    try {
      const result = await this.mail.send({ to, ...rendered });
      await this.prisma.emailLog.update({
        where: { id: log.id },
        data: { status: result.simulated ? 'SIMULATED' : 'SENT', sentAt: new Date(), attempts: 1 },
      });
    } catch (err) {
      await this.prisma.emailLog.update({ where: { id: log.id }, data: { status: 'FAILED', error: String(err), attempts: 1 } });
      throw err;
    }
  }

  private async enqueue(template: EmailTemplate, to: string, relatedType: string, relatedId: string, params: SendEmailJob['params']): Promise<void> {
    try {
      const log = await this.prisma.emailLog.create({ data: { template, to, subject: template, relatedType, relatedId } });
      await this.queue.add(JOBS.SEND_EMAIL, { logId: log.id, template, to, params }, { jobId: `email-${log.id}` });
    } catch (err) {
      this.logger.error({ err, template, relatedId }, 'Failed to enqueue email');
    }
  }

  private async ownerEmail(): Promise<string> {
    return this.config.get('OWNER_NOTIFICATION_EMAIL') ?? (await this.settings.getRaw()).email;
  }
}
