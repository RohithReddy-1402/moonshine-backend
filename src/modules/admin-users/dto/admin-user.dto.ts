import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { AdminRole } from '@prisma/client';
import { IsBoolean, IsEmail, IsEnum, IsOptional, IsString, Length, Matches } from 'class-validator';
import { ToLowerTrim, Trim } from '../../../common/utils/transform.util';

const STRONG = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d).{10,128}$/;
const STRONG_MSG = 'password must be at least 10 characters with upper, lower case and a digit';

export class CreateAdminUserDto {
  @ToLowerTrim()
  @IsEmail()
  email: string;

  @Trim()
  @IsString()
  @Length(2, 100)
  name: string;

  @Matches(STRONG, { message: STRONG_MSG })
  password: string;

  @ApiProperty({ enum: AdminRole })
  @IsEnum(AdminRole)
  role: AdminRole;
}

export class UpdateAdminUserDto {
  @IsOptional()
  @Trim()
  @IsString()
  @Length(2, 100)
  name?: string;

  @ApiPropertyOptional({ enum: AdminRole })
  @IsOptional()
  @IsEnum(AdminRole)
  role?: AdminRole;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  @IsOptional()
  @Matches(STRONG, { message: STRONG_MSG })
  password?: string;
}

export class ChangePasswordDto {
  @IsString()
  @Length(8, 128)
  currentPassword: string;

  @Matches(STRONG, { message: STRONG_MSG })
  newPassword: string;
}

export class AdminUserDto {
  id: string;
  email: string;
  name: string;
  @ApiProperty({ enum: AdminRole })
  role: AdminRole;
  isActive: boolean;
  lastLoginAt: Date | null;
  createdAt: Date;
}
