import { Injectable } from '@nestjs/common';
import { ContactMessage, Prisma } from '@prisma/client';
import { Paginated } from '../../common/dto/pagination.dto';
import { AppException } from '../../common/exceptions/app.exception';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import { SequenceService } from '../../infrastructure/prisma/sequence.service';
import { NotificationsService } from '../notifications/notifications.service';
import { ContactAcceptedDto, ContactMessageDto, CreateContactDto, MessageQueryDto, UpdateMessageDto } from './dto/contact.dto';

const ACCEPTED = 'Thank you for reaching out! We will reply within 24 hours.';

@Injectable()
export class ContactService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly sequences: SequenceService,
    private readonly notifications: NotificationsService,
  ) {}

  async submit(dto: CreateContactDto): Promise<ContactAcceptedDto> {
    if (dto.company_website || dto.honeypot) return { id: null, message: ACCEPTED };
    const message = await this.prisma.$transaction(async (tx) =>
      tx.contactMessage.create({
        data: {
          id: await this.sequences.nextMessageId(tx),
          name: dto.name,
          phone: dto.phone,
          email: dto.email,
          subject: dto.subject || 'General Inquiry',
          message: dto.message,
          imageUrl: dto.imageUrl ?? null,
        },
      }),
    );
    await this.notifications.contactReceived(message);
    return { id: message.id, message: ACCEPTED };
  }

  async list(q: MessageQueryDto): Promise<Paginated<ContactMessageDto>> {
    const where: Prisma.ContactMessageWhereInput = {
      ...(q.status ? { status: q.status } : {}),
      ...(q.subject ? { subject: { equals: q.subject, mode: 'insensitive' } } : {}),
      ...(q.search
        ? {
            OR: [
              { name: { contains: q.search, mode: 'insensitive' } },
              { email: { contains: q.search, mode: 'insensitive' } },
              { phone: { contains: q.search } },
              { subject: { contains: q.search, mode: 'insensitive' } },
              { message: { contains: q.search, mode: 'insensitive' } },
            ],
          }
        : {}),
    };
    const [rows, total, unreadCount] = await Promise.all([
      this.prisma.contactMessage.findMany({ where, orderBy: { createdAt: 'desc' }, skip: q.skip, take: q.limit }),
      this.prisma.contactMessage.count({ where }),
      this.prisma.contactMessage.count({ where: { status: 'unread' } }),
    ]);
    return Paginated.of(rows.map(toDto), total, q, { unreadCount });
  }

  async update(id: string, dto: UpdateMessageDto): Promise<ContactMessageDto> {
    const existing = await this.prisma.contactMessage.findUnique({ where: { id } });
    if (!existing) throw AppException.notFound('Message', id);
    const row = await this.prisma.contactMessage.update({
      where: { id },
      data: {
        ...(dto.status ? { status: dto.status } : {}),
        ...(dto.status === 'replied' ? { repliedAt: new Date() } : {}),
        ...(dto.replyNote !== undefined ? { replyNote: dto.replyNote || null } : {}),
      },
    });
    return toDto(row);
  }

  async remove(id: string): Promise<void> {
    const res = await this.prisma.contactMessage.deleteMany({ where: { id } });
    if (!res.count) throw AppException.notFound('Message', id);
  }
}

function toDto(m: ContactMessage): ContactMessageDto {
  return {
    id: m.id,
    name: m.name,
    phone: m.phone,
    email: m.email,
    subject: m.subject,
    message: m.message,
    imageUrl: m.imageUrl,
    status: m.status,
    replyNote: m.replyNote,
    repliedAt: m.repliedAt,
    createdAt: m.createdAt,
  };
}
