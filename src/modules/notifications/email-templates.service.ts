import { Injectable } from '@nestjs/common';
import { OrderItem, StoreSettings } from '@prisma/client';
import { formatInr } from '../../common/utils/money.util';
import { escapeHtml as e } from '../../common/utils/text.util';
import { AppConfig } from '../../config/app-config.service';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import { SettingsService } from '../settings/settings.service';
import { EmailTemplate, RenderedEmail } from './notification.types';

const STATUS_COPY: Record<string, string> = {
  New: 'We have received your order.',
  Contacted: 'We have reached out to you about your order.',
  Confirmed: 'Your order is confirmed and queued for crafting.',
  Preparing: 'Your items are being handcrafted right now.',
  Ready: 'Your order is packed and ready to ship.',
  Shipped: 'Your order is on its way.',
  Delivered: 'Your order has been delivered. We hope you love it.',
  Cancelled: 'Your order has been cancelled.',
};

@Injectable()
export class EmailTemplatesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly settings: SettingsService,
    private readonly config: AppConfig,
  ) {}

  async render(template: EmailTemplate, params: Record<string, string | undefined>): Promise<RenderedEmail> {
    const s = await this.settings.getRaw();
    switch (template) {
      case 'order-placed-owner':
        return this.orderPlacedOwner(s, params.orderId!);
      case 'order-receipt-customer':
        return this.orderReceipt(s, params.orderId!);
      case 'order-status-customer':
        return this.orderStatus(s, params.orderId!, params.status!, params.note);
      case 'contact-owner':
        return this.contactOwner(s, params.messageId!);
      case 'contact-auto-reply':
        return this.contactAutoReply(s, params.messageId!);
    }
  }

  renderOtp(s: StoreSettings, code: string, minutes: number): RenderedEmail {
    const body = `<p>Your login code is</p><p style="font-size:28px;font-weight:700;letter-spacing:6px">${e(code)}</p><p>It expires in ${minutes} minutes. If you did not request it, ignore this email.</p>`;
    return {
      subject: `${code} is your ${s.businessName} login code`,
      html: this.layout(s, 'Your login code', body),
      text: `Your ${s.businessName} login code is ${code}. It expires in ${minutes} minutes.`,
    };
  }

  private async loadOrder(orderId: string) {
    return this.prisma.order.findUniqueOrThrow({ where: { id: orderId }, include: { items: true } });
  }

  private async orderPlacedOwner(s: StoreSettings, orderId: string): Promise<RenderedEmail> {
    const o = await this.loadOrder(orderId);
    const body = `
      <p><strong>${e(o.customerName)}</strong> placed order <strong>${e(o.id)}</strong> (${e(o.paymentMethod === 'RAZORPAY' ? 'paid online' : 'pay later')}).</p>
      <p>Phone: ${e(o.phone)} · Email: ${e(o.email)}${o.instagramUsername ? ` · Instagram: ${e(o.instagramUsername)}` : ''}<br/>Preferred contact: ${e(o.preferredContact)}</p>
      <p>Ship to: ${e(o.deliveryAddress)}, ${e(o.city)}, ${e(o.state)} ${e(o.pincode)}</p>
      ${this.itemsTable(o.items)}
      ${this.totals(o.subtotalPaise, o.discountPaise, o.shippingPaise, o.totalPaise)}
      ${o.giftMessage ? `<p><strong>Gift message:</strong> ${e(o.giftMessage)}</p>` : ''}
      ${o.customerNotes ? `<p><strong>Notes:</strong> ${e(o.customerNotes)}</p>` : ''}`;
    return {
      subject: `New order ${o.id} from ${o.customerName} (${formatInr(o.totalPaise)})`,
      html: this.layout(s, 'New order received', body),
      text: `New order ${o.id} from ${o.customerName}, ${formatInr(o.totalPaise)}. Phone ${o.phone}.`,
      replyTo: o.email,
    };
  }

  private async orderReceipt(s: StoreSettings, orderId: string): Promise<RenderedEmail> {
    const o = await this.loadOrder(orderId);
    const trackUrl = `${this.config.get('STOREFRONT_URL')}/track?orderId=${encodeURIComponent(o.id)}`;
    const body = `
      <p>Hi ${e(o.customerName)}, thank you for your order!</p>
      <p>Order number: <strong>${e(o.id)}</strong></p>
      ${this.itemsTable(o.items)}
      ${this.totals(o.subtotalPaise, o.discountPaise, o.shippingPaise, o.totalPaise)}
      <p>We will contact you on ${e(o.preferredContact)} shortly. You can track your order <a href="${e(trackUrl)}">here</a>.</p>`;
    return {
      subject: `Your ${s.businessName} order ${o.id}`,
      html: this.layout(s, 'Order received', body),
      text: `Thank you for your order ${o.id} (${formatInr(o.totalPaise)}). Track it at ${trackUrl}`,
      replyTo: s.email,
    };
  }

  private async orderStatus(s: StoreSettings, orderId: string, status: string, note?: string): Promise<RenderedEmail> {
    const o = await this.loadOrder(orderId);
    const trackUrl = `${this.config.get('STOREFRONT_URL')}/track?orderId=${encodeURIComponent(o.id)}`;
    const body = `
      <p>Hi ${e(o.customerName)},</p>
      <p>Order <strong>${e(o.id)}</strong> is now <strong>${e(status)}</strong>. ${e(STATUS_COPY[status] ?? '')}</p>
      ${note ? `<p>${e(note)}</p>` : ''}
      <p><a href="${e(trackUrl)}">Track your order</a></p>`;
    return {
      subject: `Order ${o.id}: ${status}`,
      html: this.layout(s, `Order ${status}`, body),
      text: `Order ${o.id} is now ${status}. ${STATUS_COPY[status] ?? ''} ${note ?? ''} Track: ${trackUrl}`,
      replyTo: s.email,
    };
  }

  private async contactOwner(s: StoreSettings, messageId: string): Promise<RenderedEmail> {
    const m = await this.prisma.contactMessage.findUniqueOrThrow({ where: { id: messageId } });
    const body = `
      <p><strong>${e(m.name)}</strong> (${e(m.email)}, ${e(m.phone)}) wrote:</p>
      <p><strong>${e(m.subject)}</strong></p>
      <p style="white-space:pre-wrap">${e(m.message)}</p>
      ${m.imageUrl ? `<p><a href="${e(m.imageUrl)}">Attached image</a></p>` : ''}`;
    return {
      subject: `New message ${m.id}: ${m.subject}`,
      html: this.layout(s, 'New contact message', body),
      text: `${m.name} (${m.email}, ${m.phone}): ${m.subject}\n\n${m.message}`,
      replyTo: m.email,
    };
  }

  private async contactAutoReply(s: StoreSettings, messageId: string): Promise<RenderedEmail> {
    const m = await this.prisma.contactMessage.findUniqueOrThrow({ where: { id: messageId } });
    const body = `<p>Hi ${e(m.name)},</p><p>Thanks for reaching out about "${e(m.subject)}". We have received your message (${e(m.id)}) and will reply within 24 hours.</p>`;
    return {
      subject: `We received your message — ${s.businessName}`,
      html: this.layout(s, 'Message received', body),
      text: `Hi ${m.name}, we received your message ${m.id} and will reply within 24 hours.`,
      replyTo: s.email,
    };
  }

  private itemsTable(items: OrderItem[]): string {
    const rows = items
      .map((i) => {
        const custom = Object.entries((i.customization ?? {}) as Record<string, string>)
          .map(([k, v]) => `${e(k)}: ${e(v)}`)
          .join(', ');
        return `<tr><td style="padding:8px;border-bottom:1px solid #eee">${e(i.productName)}${i.variantName ? ` (${e(i.variantName)})` : ''}${custom ? `<br/><small style="color:#777">${custom}</small>` : ''}</td><td style="padding:8px;border-bottom:1px solid #eee;text-align:center">${i.quantity}</td><td style="padding:8px;border-bottom:1px solid #eee;text-align:right">${formatInr(i.unitPricePaise * i.quantity)}</td></tr>`;
      })
      .join('');
    return `<table style="width:100%;border-collapse:collapse;margin:16px 0"><thead><tr><th style="text-align:left;padding:8px">Item</th><th style="padding:8px">Qty</th><th style="text-align:right;padding:8px">Total</th></tr></thead><tbody>${rows}</tbody></table>`;
  }

  private totals(subtotal: number, discount: number, shipping: number, total: number): string {
    return `<p style="text-align:right">Subtotal: ${formatInr(subtotal)}<br/>${discount ? `Coupon discount: −${formatInr(discount)}<br/>` : ''}Shipping: ${shipping ? formatInr(shipping) : 'Free'}<br/><strong>Total: ${formatInr(total)}</strong></p>`;
  }

  private layout(s: StoreSettings, heading: string, body: string): string {
    return `<!doctype html><html><body style="margin:0;padding:24px;background:#f9f6f0;font-family:Helvetica,Arial,sans-serif;color:#2d241e"><div style="max-width:620px;margin:0 auto;background:#fff;border:1px solid #e2d9cd;border-radius:12px;overflow:hidden"><div style="background:#4a3b32;color:#f7f3ed;padding:20px;text-align:center"><div style="font-size:20px;font-weight:600">${e(s.businessName)}</div><div style="opacity:.85;font-size:13px;margin-top:4px">${e(heading)}</div></div><div style="padding:24px;font-size:14px;line-height:1.6">${body}</div><div style="padding:16px;text-align:center;font-size:12px;color:#8a7b6e;border-top:1px solid #eee">${e(s.address)} · ${e(s.phone)}</div></div></body></html>`;
  }
}
