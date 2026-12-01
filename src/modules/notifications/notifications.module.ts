import { DynamicModule, Module } from '@nestjs/common';
import { SettingsModule } from '../settings/settings.module';
import { AdminEmailLogsController } from './admin-email-logs.controller';
import { EmailTemplatesService } from './email-templates.service';
import { NotificationsProcessor } from './notifications.processor';
import { NotificationsService } from './notifications.service';

@Module({})
export class NotificationsModule {
  static register(withWorkers: boolean): DynamicModule {
    return {
      module: NotificationsModule,
      global: true,
      imports: [SettingsModule],
      controllers: [AdminEmailLogsController],
      providers: [EmailTemplatesService, NotificationsService, ...(withWorkers ? [NotificationsProcessor] : [])],
      exports: [NotificationsService],
    };
  }
}
