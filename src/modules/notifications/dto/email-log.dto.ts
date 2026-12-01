import { ApiPropertyOptional } from '@nestjs/swagger';
import { EmailStatus } from '@prisma/client';
import { IsEnum, IsOptional, IsString } from 'class-validator';
import { PaginationQueryDto } from '../../../common/dto/pagination.dto';

export class EmailLogQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ enum: EmailStatus })
  @IsOptional()
  @IsEnum(EmailStatus)
  status?: EmailStatus;

  @IsOptional()
  @IsString()
  relatedId?: string;
}

export class EmailLogDto {
  id: string;
  template: string;
  to: string;
  subject: string;
  status: EmailStatus;
  error: string | null;
  relatedType: string | null;
  relatedId: string | null;
  attempts: number;
  sentAt: Date | null;
  createdAt: Date;
}
