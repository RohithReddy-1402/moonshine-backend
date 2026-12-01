import { Controller, Get, Header, Inject } from '@nestjs/common';
import { ApiExcludeEndpoint, ApiOperation, ApiTags } from '@nestjs/swagger';
import { SkipThrottle } from '@nestjs/throttler';
import { HealthCheck, HealthCheckError, HealthCheckResult, HealthCheckService, HealthIndicatorResult } from '@nestjs/terminus';
import Redis from 'ioredis';
import { register } from 'prom-client';
import { Public } from '../../common/decorators/auth.decorators';
import { RawResponse } from '../../common/decorators/raw-response.decorator';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import { REDIS } from '../../infrastructure/redis/redis.module';

@ApiTags('Health')
@Public()
@SkipThrottle()
@RawResponse()
@Controller()
export class HealthController {
  constructor(
    private readonly health: HealthCheckService,
    private readonly prisma: PrismaService,
    @Inject(REDIS) private readonly redis: Redis,
  ) {}

  @Get('health/live')
  @ApiOperation({ summary: 'Liveness probe' })
  live(): { status: string; uptime: number } {
    return { status: 'ok', uptime: Math.round(process.uptime()) };
  }

  @Get('health/ready')
  @HealthCheck()
  @ApiOperation({ summary: 'Readiness probe (PostgreSQL + Redis)' })
  ready(): Promise<HealthCheckResult> {
    return this.health.check([() => this.check('database', () => this.prisma.ping()), () => this.check('redis', () => this.redis.ping())]);
  }

  @Get('metrics')
  @ApiExcludeEndpoint()
  @Header('Content-Type', register.contentType)
  metrics(): Promise<string> {
    return register.metrics();
  }

  private async check(key: string, fn: () => Promise<unknown>): Promise<HealthIndicatorResult> {
    const started = Date.now();
    try {
      await fn();
      return { [key]: { status: 'up', latencyMs: Date.now() - started } };
    } catch (err) {
      throw new HealthCheckError(`${key} unavailable`, { [key]: { status: 'down', message: (err as Error).message } });
    }
  }
}
