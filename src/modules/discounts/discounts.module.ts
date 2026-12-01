import { DynamicModule, Module } from '@nestjs/common';
import { AdminDiscountsController } from './discounts.controller';
import { DiscountsService } from './discounts.service';
import { PricingProcessor } from './pricing.processor';
import { PricingService } from './pricing.service';

@Module({})
export class DiscountsModule {
  static register(withWorkers: boolean): DynamicModule {
    return {
      module: DiscountsModule,
      global: true,
      controllers: [AdminDiscountsController],
      providers: [DiscountsService, PricingService, ...(withWorkers ? [PricingProcessor] : [])],
      exports: [PricingService],
    };
  }
}
