import { InjectQueue, Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger, OnApplicationBootstrap } from '@nestjs/common';
import { Job, Queue } from 'bullmq';
import { JOBS, QUEUES } from '../../infrastructure/queue/queues';
import { OrdersService } from './orders.service';

const SWEEP = 'expire-overdue-sweep';

@Processor(QUEUES.ORDERS, { concurrency: 5 })
export class OrdersProcessor extends WorkerHost implements OnApplicationBootstrap {
  private readonly logger = new Logger(OrdersProcessor.name);

  constructor(
    private readonly orders: OrdersService,
    @InjectQueue(QUEUES.ORDERS) private readonly queue: Queue,
  ) {
    super();
  }

  async onApplicationBootstrap(): Promise<void> {
    await this.queue.upsertJobScheduler('expire-overdue-every-5m', { every: 5 * 60_000 }, { name: SWEEP, opts: { attempts: 1 } });
  }

  async process(job: Job<{ orderId?: string }>): Promise<void> {
    if (job.name === JOBS.EXPIRE_ORDER && job.data.orderId) {
      await this.orders.expire(job.data.orderId);
    } else if (job.name === SWEEP) {
      const n = await this.orders.expireOverdue();
      if (n) this.logger.log(`Sweep expired ${n} unpaid order(s)`);
    }
  }
}
