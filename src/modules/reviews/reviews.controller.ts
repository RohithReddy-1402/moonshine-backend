import { Body, Controller, Delete, Get, HttpStatus, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { ApiEnvelope } from '../../common/decorators/api-envelope.decorator';
import { AdminOnly, OptionalAuth, Public } from '../../common/decorators/auth.decorators';
import { ClientIp, CurrentUser } from '../../common/decorators/current-user.decorator';
import { MessageDto } from '../../common/dto/envelope.dto';
import { Paginated } from '../../common/dto/pagination.dto';
import { Principal } from '../../common/types/principal';
import { AuditService } from '../../infrastructure/audit/audit.service';
import {
  AdminReviewDto,
  AdminReviewQueryDto,
  CreateReviewDto,
  CreateReviewResponseDto,
  ModerateReviewDto,
  ReviewDto,
  ReviewQueryDto,
} from './dto/review.dto';
import { ReviewsService } from './reviews.service';

@ApiTags('Reviews')
@Controller('reviews')
export class ReviewsController {
  constructor(private readonly reviews: ReviewsService) {}

  @Public()
  @Get()
  @ApiOperation({ summary: 'Approved reviews; meta.ratingSummary has the average and distribution' })
  @ApiEnvelope(ReviewDto, { paginated: true })
  list(@Query() q: ReviewQueryDto): Promise<Paginated<ReviewDto>> {
    return this.reviews.listPublic(q);
  }

  @Public()
  @OptionalAuth()
  @Post()
  @Throttle({ default: { limit: 5, ttl: 600_000 } })
  @ApiOperation({ summary: 'Submit a review; verified when the order and contact match' })
  @ApiEnvelope(CreateReviewResponseDto, { status: HttpStatus.CREATED })
  create(@Body() dto: CreateReviewDto, @CurrentUser() user?: Principal): Promise<CreateReviewResponseDto> {
    return this.reviews.create(dto, user);
  }
}

@ApiTags('Admin · Reviews')
@AdminOnly()
@Controller('admin/reviews')
export class AdminReviewsController {
  constructor(
    private readonly reviews: ReviewsService,
    private readonly audit: AuditService,
  ) {}

  @Get()
  @ApiOperation({ summary: 'All reviews for moderation' })
  @ApiEnvelope(AdminReviewDto, { paginated: true })
  list(@Query() q: AdminReviewQueryDto): Promise<Paginated<AdminReviewDto>> {
    return this.reviews.adminList(q);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Approve, reject, hide or feature a review' })
  @ApiEnvelope(AdminReviewDto)
  async moderate(@Param('id') id: string, @Body() dto: ModerateReviewDto, @CurrentUser() user: Principal, @ClientIp() ip: string): Promise<AdminReviewDto> {
    const r = await this.reviews.moderate(id, dto);
    await this.audit.record(user, 'review.moderate', 'review', id, dto, ip);
    return r;
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Delete a review' })
  @ApiEnvelope(MessageDto)
  async remove(@Param('id') id: string, @CurrentUser() user: Principal, @ClientIp() ip: string): Promise<MessageDto> {
    await this.reviews.remove(id);
    await this.audit.record(user, 'review.delete', 'review', id, undefined, ip);
    return { message: 'Review deleted.' };
  }
}
