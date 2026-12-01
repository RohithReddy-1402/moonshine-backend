import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { MessageStatus } from '@prisma/client';
import { IsEmail, IsEnum, IsOptional, IsString, IsUrl, Length } from 'class-validator';
import { PaginationQueryDto } from '../../../common/dto/pagination.dto';
import { ToLowerTrim, Trim } from '../../../common/utils/transform.util';

export class CreateContactDto {
  @Trim()
  @IsString()
  @Length(2, 100)
  name: string;

  @Trim()
  @IsString()
  @Length(8, 20)
  phone: string;

  @ToLowerTrim()
  @IsEmail()
  email: string;

  @IsOptional()
  @Trim()
  @IsString()
  @Length(0, 150)
  subject?: string;

  @Trim()
  @IsString()
  @Length(5, 3000)
  message: string;

  @IsOptional()
  @IsUrl({ require_protocol: true, require_tld: false, protocols: ['https', 'http'] })
  imageUrl?: string;

  @ApiPropertyOptional({ description: 'Honeypot; must stay empty' })
  @IsOptional()
  @IsString()
  company_website?: string;

  @ApiPropertyOptional({ description: 'Honeypot; must stay empty' })
  @IsOptional()
  @IsString()
  honeypot?: string;
}

export class ContactMessageDto {
  @ApiProperty({ example: 'MSG-2026-0001' })
  id: string;
  name: string;
  phone: string;
  email: string;
  subject: string;
  message: string;
  imageUrl: string | null;
  @ApiProperty({ enum: MessageStatus })
  status: MessageStatus;
  replyNote: string | null;
  repliedAt: Date | null;
  createdAt: Date;
}

export class ContactAcceptedDto {
  id: string | null;
  message: string;
}

export class MessageQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ enum: MessageStatus })
  @IsOptional()
  @IsEnum(MessageStatus)
  status?: MessageStatus;

  @IsOptional()
  @Trim()
  @IsString()
  @Length(1, 150)
  subject?: string;

  @IsOptional()
  @Trim()
  @IsString()
  @Length(1, 100)
  search?: string;
}

export class UpdateMessageDto {
  @ApiPropertyOptional({ enum: MessageStatus })
  @IsOptional()
  @IsEnum(MessageStatus)
  status?: MessageStatus;

  @IsOptional()
  @Trim()
  @IsString()
  @Length(0, 2000)
  replyNote?: string;
}
