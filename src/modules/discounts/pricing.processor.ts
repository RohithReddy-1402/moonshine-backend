import { InjectQueue, Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger, OnApplicationBootstrap } from '@nestjs/common';
import { Job, Queue } from 'bullmq';
import { JOBS, QUEUES } from '../../infrastructure/queue/queues';
import { PricingService } from './pricing.service';

@Processor(QUEUES.MAINTENANCE)
export class PricingProcessor extends WorkerHost implements OnApplicationBootstrap {
  private readonly logger = new Logger(PricingProcessor.name);

  constructor(
    private readonly pricing: PricingService,
    @InjectQueue(QUEUES.MAINTENANCE) private readonly queue: Queue,
  ) {
    super();
  }

  async onApplicationBootstrap(): Promise<void> {
    await this.queue.upsertJobScheduler('recompute-prices-every-10m', { every: 10 * 60_000 }, { name: JOBS.RECOMPUTE_PRICES, opts: { attempts: 1 } });
  }

  async process(job: Job): Promise<void> {
    if (job.name === JOBS.RECOMPUTE_PRICES) {
      const changed = await this.pricing.recompute();
      this.logger.debug(`Scheduled price recompute changed ${changed} product(s)`);
    }
  }
}
