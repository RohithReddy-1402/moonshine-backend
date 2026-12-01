import { Global, Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { AppConfig } from '../../config/app-config.service';
import { CustomersModule } from '../customers/customers.module';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { OtpService } from './otp.service';
import { SmsService } from './sms.service';
import { TokenService } from './token.service';

@Global()
@Module({
  imports: [
    JwtModule.registerAsync({
      global: true,
      inject: [AppConfig],
      useFactory: (config: AppConfig) => ({
        secret: config.get('JWT_SECRET'),
        signOptions: { issuer: 'moonshine-api', audience: 'moonshine' },
        verifyOptions: { issuer: 'moonshine-api', audience: 'moonshine', algorithms: ['HS256'] },
      }),
    }),
    CustomersModule,
  ],
  controllers: [AuthController],
  providers: [AuthService, TokenService, OtpService, SmsService],
  exports: [AuthService],
})
export class AuthModule {}
