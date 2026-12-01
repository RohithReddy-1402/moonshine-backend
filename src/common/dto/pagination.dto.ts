import { Type } from 'class-transformer';
import { IsInt, IsOptional, Max, Min } from 'class-validator';
import { PageMetaDto } from './envelope.dto';

export class PaginationQueryDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page: number = 1;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit: number = 20;

  get skip(): number {
    return (this.page - 1) * this.limit;
  }
}

export class Paginated<T> {
  constructor(
    public readonly items: T[],
    public readonly meta: PageMetaDto,
  ) {}

  static of<T>(items: T[], total: number, query: { page: number; limit: number }, extra: Record<string, unknown> = {}): Paginated<T> {
    return new Paginated(items, {
      page: query.page,
      limit: query.limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / query.limit)),
      ...extra,
    });
  }
}
