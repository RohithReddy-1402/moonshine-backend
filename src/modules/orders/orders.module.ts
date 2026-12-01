import { DynamicModule, Module } from '@nestjs/common';
import { CheckoutModule } from '../checkout/checkout.module';
import { AdminOrdersController, MyOrdersController, OrdersController } from './orders.controller';
import { OrdersProcessor } from './orders.processor';
import { OrdersService } from './orders.service';

@Module({})
export class OrdersModule {
  static register(withWorkers: boolean): DynamicModule {
    return {
      module: OrdersModule,
      global: true,
      imports: [CheckoutModule],
      controllers: [OrdersController, MyOrdersController, AdminOrdersController],
      providers: [OrdersService, ...(withWorkers ? [OrdersProcessor] : [])],
      exports: [OrdersService],
    };
  }
}
