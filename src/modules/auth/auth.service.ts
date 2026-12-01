import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { AdminUser, SubjectType } from '@prisma/client';
import argon2 from 'argon2';
import Redis from 'ioredis';
import { AppException } from '../../common/exceptions/app.exception';
import { ErrorCode } from '../../common/exceptions/error-codes';
import { Principal } from '../../common/types/principal';
import { isEmail, isIndianMobile, maskEmail, maskPhone, normalizeEmail, normalizePhone } from '../../common/utils/text.util';
import { AppConfig } from '../../config/app-config.service';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import { REDIS } from '../../infrastructure/redis/redis.module';
import { CustomersService, OtpChannel } from '../customers/customers.service';
import { NotificationsService } from '../notifications/notifications.service';
import {
  AdminLoginDto,
  AdminLoginResponseDto,
  AdminProfileDto,
  AuthTokensDto,
  CustomerLoginResponseDto,
  MeResponseDto,
  OtpRequestDto,
  OtpRequestedDto,
  OtpVerifyDto,
} from './dto/auth.dto';
import { OtpService } from './otp.service';
import { SmsService } from './sms.service';
import { TokenService } from './token.service';

const MAX_LOGIN_FAILURES = 5;
const LOCKOUT_SECONDS = 900;

export interface ClientContext {
  ip?: string;
  userAgent?: string;
}

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly tokens: TokenService,
    private readonly otp: OtpService,
    private readonly sms: SmsService,
    private readonly customers: CustomersService,
    private readonly notifications: NotificationsService,
    private readonly config: AppConfig,
    @Inject(REDIS) private readonly redis: Redis,
  ) {}

  async adminLogin(dto: AdminLoginDto, ctx: ClientContext): Promise<AdminLoginResponseDto> {
    const lockKey = `login:fail:${dto.email}`;
    const failures = Number((await this.redis.get(lockKey)) ?? 0);
    if (failures >= MAX_LOGIN_FAILURES) {
      throw new AppException(ErrorCode.RATE_LIMITED, 'Too many failed attempts. Try again in 15 minutes.', HttpStatus.TOO_MANY_REQUESTS);
    }
    const admin = await this.prisma.adminUser.findUnique({ where: { email: dto.email } });
    const valid = admin?.isActive ? await argon2.verify(admin.passwordHash, dto.password) : false;
    if (!admin || !valid) {
      const n = await this.redis.incr(lockKey);
      if (n === 1) await this.redis.expire(lockKey, LOCKOUT_SECONDS);
      throw AppException.unauthorized('Invalid email or password.', ErrorCode.INVALID_CREDENTIALS);
    }
    await this.redis.del(lockKey);
    const updated = await this.prisma.adminUser.update({ where: { id: admin.id }, data: { lastLoginAt: new Date() } });
    const tokens = await this.startSession('ADMIN', admin.id, { typ: 'admin', role: admin.role }, ctx);
    return { tokens, admin: toAdminProfile(updated) };
  }

  async requestOtp(dto: OtpRequestDto): Promise<OtpRequestedDto> {
    const identifier = this.normalizeIdentifier(dto.channel, dto.identifier);
    const code = await this.otp.issue(dto.channel, identifier);
    const ttl = this.config.get('OTP_TTL_SECONDS');
    if (dto.channel === 'email') {
      await this.notifications.sendOtpEmail(identifier, code, ttl);
    } else {
      await this.sms.sendOtp(identifier, code);
    }
    const target = dto.channel === 'email' ? maskEmail(identifier) : maskPhone(identifier);
    return {
      message: `A 6-digit code was sent to ${target}.`,
      expiresIn: ttl,
      ...(!this.config.isProduction && this.config.get('OTP_DEV_LOG') ? { devCode: code } : {}),
    };
  }

  async verifyOtp(dto: OtpVerifyDto, ctx: ClientContext): Promise<CustomerLoginResponseDto> {
    const identifier = this.normalizeIdentifier(dto.channel, dto.identifier);
    await this.otp.verify(dto.channel, identifier, dto.code);
    const { customer, isNew } = await this.customers.findOrCreate(dto.channel as OtpChannel, identifier, dto.name);
    const tokens = await this.startSession('CUSTOMER', customer.id, { typ: 'customer' }, ctx);
    return { tokens, customer: this.customers.toDto(customer), isNewCustomer: isNew };
  }

  async refresh(refreshToken: string | undefined, ctx: ClientContext): Promise<AuthTokensDto> {
    if (!refreshToken) throw AppException.unauthorized('Refresh token is required.');
    const hash = this.tokens.hash(refreshToken);
    const session = await this.prisma.session.findUnique({ where: { tokenHash: hash } });

    if (!session) {
      const reused = await this.prisma.session.findUnique({ where: { previousTokenHash: hash } });
      if (reused && !reused.revokedAt) {
        await this.prisma.session.update({ where: { id: reused.id }, data: { revokedAt: new Date() } });
      }
      throw AppException.unauthorized('Session is no longer valid. Please log in again.');
    }
    if (session.revokedAt || session.expiresAt < new Date()) {
      throw AppException.unauthorized('Session has expired. Please log in again.');
    }

    const principal = await this.principalFor(session.subjectType, session.adminId ?? session.customerId!, session.id);
    const next = this.tokens.newRefreshToken();
    await this.prisma.session.update({
      where: { id: session.id },
      data: { tokenHash: next.hash, previousTokenHash: hash, expiresAt: next.expiresAt, lastUsedAt: new Date(), ip: ctx.ip, userAgent: ctx.userAgent },
    });
    return this.tokens.issue(principal, next.token, next.expiresAt);
  }

  async logout(sessionId: string): Promise<void> {
    await this.prisma.session.updateMany({ where: { id: sessionId, revokedAt: null }, data: { revokedAt: new Date() } });
  }

  async logoutByRefreshToken(refreshToken: string): Promise<void> {
    await this.prisma.session.updateMany({ where: { tokenHash: this.tokens.hash(refreshToken), revokedAt: null }, data: { revokedAt: new Date() } });
  }

  async me(user: Principal): Promise<MeResponseDto> {
    if (user.typ === 'admin') {
      const admin = await this.prisma.adminUser.findUnique({ where: { id: user.sub } });
      if (!admin || !admin.isActive) throw AppException.unauthorized();
      return { type: 'admin', admin: toAdminProfile(admin) };
    }
    return { type: 'customer', customer: await this.customers.getMe(user.sub) };
  }

  private async startSession(subjectType: SubjectType, subjectId: string, claims: Omit<Principal, 'sub' | 'sid'>, ctx: ClientContext): Promise<AuthTokensDto> {
    const refresh = this.tokens.newRefreshToken();
    const session = await this.prisma.session.create({
      data: {
        subjectType,
        adminId: subjectType === 'ADMIN' ? subjectId : null,
        customerId: subjectType === 'CUSTOMER' ? subjectId : null,
        tokenHash: refresh.hash,
        expiresAt: refresh.expiresAt,
        ip: ctx.ip,
        userAgent: ctx.userAgent?.slice(0, 300),
      },
    });
    return this.tokens.issue({ ...claims, sub: subjectId, sid: session.id }, refresh.token, refresh.expiresAt);
  }

  private async principalFor(type: SubjectType, subjectId: string, sid: string): Promise<Principal> {
    if (type === 'ADMIN') {
      const admin = await this.prisma.adminUser.findUnique({ where: { id: subjectId } });
      if (!admin || !admin.isActive) throw AppException.unauthorized('Account is disabled.');
      return { sub: admin.id, typ: 'admin', role: admin.role, sid };
    }
    await this.customers.findById(subjectId);
    return { sub: subjectId, typ: 'customer', sid };
  }

  private normalizeIdentifier(channel: 'email' | 'phone', raw: string): string {
    if (channel === 'email') {
      if (!isEmail(raw)) throw AppException.badRequest('Please enter a valid email address.');
      return normalizeEmail(raw);
    }
    if (!isIndianMobile(raw)) throw AppException.badRequest('Please enter a valid 10-digit Indian mobile number.');
    return normalizePhone(raw);
  }
}

export function toAdminProfile(a: AdminUser): AdminProfileDto {
  return { id: a.id, email: a.email, name: a.name, role: a.role, lastLoginAt: a.lastLoginAt, createdAt: a.createdAt };
}
