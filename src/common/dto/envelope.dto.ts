import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class PageMetaDto {
  @ApiProperty({ example: 1 })
  page: number;

  @ApiProperty({ example: 20 })
  limit: number;

  @ApiProperty({ example: 57 })
  total: number;

  @ApiProperty({ example: 3 })
  totalPages: number;

  [key: string]: unknown;
}

export class ErrorBodyDto {
  @ApiProperty({ example: 'VALIDATION_FAILED' })
  code: string;

  @ApiProperty({ example: 'Request validation failed.' })
  message: string;

  @ApiPropertyOptional({ type: 'array', items: { type: 'object' } })
  details?: Record<string, unknown>[];
}

export class ErrorResponseDto {
  @ApiProperty({ example: false })
  success: boolean;

  @ApiProperty({ type: ErrorBodyDto })
  error: ErrorBodyDto;

  @ApiProperty({ example: '9f1c2a34-5b6d-4e7f-8a9b-0c1d2e3f4a5b' })
  requestId: string;
}

export class MessageDto {
  @ApiProperty({ example: 'Done.' })
  message: string;
}
