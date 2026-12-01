import { OnWorkerEvent, Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import { Job } from 'bullmq';
import { MailService } from '../../infrastructure/mail/mail.service';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import { QUEUES } from '../../infrastructure/queue/queues';
import { EmailTemplatesService } from './email-templates.service';
import { SendEmailJob } from './notification.types';

@Processor(QUEUES.NOTIFICATIONS, { concurrency: 5 })
export class NotificationsProcessor extends WorkerHost {
  private readonly logger = new Logger(NotificationsProcessor.name);

  constructor(
    private readonly templates: EmailTemplatesService,
    private readonly mail: MailService,
    private readonly prisma: PrismaService,
  ) {
    super();
  }

  async process(job: Job<SendEmailJob>): Promise<void> {
    const { logId, template, to, params } = job.data;
    const rendered = await this.templates.render(template, params);
    const result = await this.mail.send({ to, ...rendered });
    await this.prisma.emailLog.update({
      where: { id: logId },
      data: {
        subject: rendered.subject,
        status: result.simulated ? 'SIMULATED' : 'SENT',
        sentAt: new Date(),
        attempts: job.attemptsMade + 1,
        error: null,
      },
    });
  }

  @OnWorkerEvent('failed')
  async onFailed(job: Job<SendEmailJob> | undefined, error: Error): Promise<void> {
    if (!job) return;
    const final = job.attemptsMade >= (job.opts.attempts ?? 1);
    this.logger.warn({ jobId: job.id, attempts: job.attemptsMade, final, err: error.message }, 'Email job failed');
    await this.prisma.emailLog
      .update({
        where: { id: job.data.logId },
        data: { status: final ? 'FAILED' : 'QUEUED', error: error.message.slice(0, 500), attempts: job.attemptsMade },
      })
      .catch(() => undefined);
  }
}
