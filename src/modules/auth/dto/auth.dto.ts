import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { AdminRole } from '@prisma/client';
import { IsEmail, IsIn, IsOptional, IsString, Length, Matches } from 'class-validator';
import { ToLowerTrim, Trim } from '../../../common/utils/transform.util';
import { CustomerDto } from '../../customers/dto/customer.dto';

export class AdminLoginDto {
  @ApiProperty({ example: 'owner@moonshine.in' })
  @ToLowerTrim()
  @IsEmail()
  email: string;

  @ApiProperty({ example: 'change-me-please' })
  @IsString()
  @Length(8, 128)
  password: string;
}

export class OtpRequestDto {
  @ApiProperty({ enum: ['email', 'phone'] })
  @IsIn(['email', 'phone'])
  channel: 'email' | 'phone';

  @ApiProperty({ example: 'priya@example.com', description: 'Email address or 10-digit Indian mobile number' })
  @Trim()
  @IsString()
  @Length(5, 120)
  identifier: string;
}

export class OtpVerifyDto extends OtpRequestDto {
  @ApiProperty({ example: '482913' })
  @Matches(/^\d{6}$/, { message: 'code must be 6 digits' })
  code: string;

  @ApiPropertyOptional({ example: 'Priya Sharma', description: 'Used only when the account is created' })
  @IsOptional()
  @Trim()
  @IsString()
  @Length(2, 100)
  name?: string;
}

export class RefreshDto {
  @ApiPropertyOptional({ description: 'Optional when the refresh cookie is sent' })
  @IsOptional()
  @IsString()
  @Length(20, 200)
  refreshToken?: string;
}

export class OtpRequestedDto {
  @ApiProperty({ example: 'A 6-digit code was sent to pr***@example.com.' })
  message: string;

  @ApiProperty({ example: 300 })
  expiresIn: number;

  @ApiPropertyOptional({ description: 'Only outside production when OTP_DEV_LOG=true' })
  devCode?: string;
}

export class AuthTokensDto {
  @ApiProperty({ example: 'Bearer' })
  tokenType: 'Bearer';
  accessToken: string;
  @ApiProperty({ example: 900, description: 'Seconds' })
  accessTokenExpiresIn: number;
  refreshToken: string;
  refreshTokenExpiresAt: Date;
}

export class AdminProfileDto {
  id: string;
  email: string;
  name: string;
  @ApiProperty({ enum: AdminRole })
  role: AdminRole;
  lastLoginAt: Date | null;
  createdAt: Date;
}

export class AdminLoginResponseDto {
  tokens: AuthTokensDto;
  admin: AdminProfileDto;
}

export class CustomerLoginResponseDto {
  tokens: AuthTokensDto;
  customer: CustomerDto;
  isNewCustomer: boolean;
}

export class MeResponseDto {
  @ApiProperty({ enum: ['admin', 'customer'] })
  type: 'admin' | 'customer';
  admin?: AdminProfileDto;
  customer?: CustomerDto;
}
