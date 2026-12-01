import { Module } from '@nestjs/common';
import { AdminCustomersController, MeController } from './customers.controller';
import { CustomersService } from './customers.service';

@Module({
  controllers: [MeController, AdminCustomersController],
  providers: [CustomersService],
  exports: [CustomersService],
})
export class CustomersModule {}
