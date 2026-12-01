import { Injectable, Logger } from '@nestjs/common';
import nodemailer, { Transporter } from 'nodemailer';
import { AppConfig } from '../../config/app-config.service';

export interface MailMessage {
  to: string;
  subject: string;
  html: string;
  text: string;
  replyTo?: string;
}

export interface MailResult {
  delivered: boolean;
  simulated: boolean;
  messageId?: string;
}

@Injectable()
export class MailService {
  private readonly logger = new Logger(MailService.name);
  private readonly transporter?: Transporter;

  constructor(private readonly config: AppConfig) {
    const host = config.get('SMTP_HOST');
    if (host) {
      this.transporter = nodemailer.createTransport({
        host,
        port: config.get('SMTP_PORT'),
        secure: config.get('SMTP_SECURE'),
        auth: config.get('SMTP_USER') ? { user: config.get('SMTP_USER'), pass: config.get('SMTP_PASSWORD') } : undefined,
        pool: true,
        maxConnections: 3,
      });
    }
  }

  get enabled(): boolean {
    return Boolean(this.transporter);
  }

  async send(message: MailMessage): Promise<MailResult> {
    if (!this.transporter) {
      this.logger.warn({ to: message.to }, 'SMTP not configured; email simulated');
      return { delivered: false, simulated: true };
    }
    const info = await this.transporter.sendMail({
      from: this.config.get('MAIL_FROM'),
      to: message.to,
      subject: message.subject,
      html: message.html,
      text: message.text,
      replyTo: message.replyTo,
    });
    return { delivered: true, simulated: false, messageId: info.messageId };
  }
}
