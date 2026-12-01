import { Injectable } from '@nestjs/common';
import { PrismaService, Tx } from './prisma.service';

@Injectable()
export class SequenceService {
  constructor(private readonly prisma: PrismaService) {}

  async next(key: string, tx?: Tx): Promise<number> {
    const client = tx ?? this.prisma;
    const rows = await client.$queryRaw<{ value: number }[]>`
      INSERT INTO sequences (key, value) VALUES (${key}, 1)
      ON CONFLICT (key) DO UPDATE SET value = sequences.value + 1
      RETURNING value
    `;
    return Number(rows[0].value);
  }

  async nextOrderId(tx?: Tx, now = new Date()): Promise<string> {
    const year = now.getFullYear();
    const n = await this.next(`order:${year}`, tx);
    return `ORD-${year}-${String(n).padStart(5, '0')}`;
  }

  async nextMessageId(tx?: Tx, now = new Date()): Promise<string> {
    const year = now.getFullYear();
    const n = await this.next(`message:${year}`, tx);
    return `MSG-${year}-${String(n).padStart(4, '0')}`;
  }
}
