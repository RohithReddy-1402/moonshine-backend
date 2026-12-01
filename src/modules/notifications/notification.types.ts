export type EmailTemplate =
  | 'order-placed-owner'
  | 'order-receipt-customer'
  | 'order-status-customer'
  | 'contact-owner'
  | 'contact-auto-reply';

export interface SendEmailJob {
  logId: string;
  template: EmailTemplate;
  to: string;
  params: Record<string, string | undefined>;
}

export interface RenderedEmail {
  subject: string;
  html: string;
  text: string;
  replyTo?: string;
}
