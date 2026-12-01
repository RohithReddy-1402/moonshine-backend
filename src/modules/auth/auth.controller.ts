import { Body, Controller, Get, HttpCode, HttpStatus, Post, Req, Res } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { CookieOptions, Response } from 'express';
import { ApiEnvelope } from '../../common/decorators/api-envelope.decorator';
import { AnyAuthenticated, Public } from '../../common/decorators/auth.decorators';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { MessageDto } from '../../common/dto/envelope.dto';
import { Principal } from '../../common/types/principal';
import { AppRequest } from '../../common/types/request';
import { AppConfig } from '../../config/app-config.service';
import { AuthService, ClientContext } from './auth.service';
import {
  AdminLoginDto,
  AdminLoginResponseDto,
  AuthTokensDto,
  CustomerLoginResponseDto,
  MeResponseDto,
  OtpRequestDto,
  OtpRequestedDto,
  OtpVerifyDto,
  RefreshDto,
} from './dto/auth.dto';

export const REFRESH_COOKIE = 'ms_rt';

@ApiTags('Auth')
@Controller('auth')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly config: AppConfig,
  ) {}

  @Public()
  @Post('admin/login')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @ApiOperation({ summary: 'Admin login with email and password' })
  @ApiEnvelope(AdminLoginResponseDto)
  async adminLogin(@Body() dto: AdminLoginDto, @Req() req: AppRequest, @Res({ passthrough: true }) res: Response): Promise<AdminLoginResponseDto> {
    const result = await this.auth.adminLogin(dto, this.ctx(req));
    this.setRefreshCookie(res, result.tokens);
    return result;
  }

  @Public()
  @Post('customer/otp/request')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 5, ttl: 900_000 } })
  @ApiOperation({ summary: 'Send a 6-digit login code to an email or phone' })
  @ApiEnvelope(OtpRequestedDto)
  requestOtp(@Body() dto: OtpRequestDto): Promise<OtpRequestedDto> {
    return this.auth.requestOtp(dto);
  }

  @Public()
  @Post('customer/otp/verify')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 10, ttl: 900_000 } })
  @ApiOperation({ summary: 'Verify the code; creates the customer on first login' })
  @ApiEnvelope(CustomerLoginResponseDto)
  async verifyOtp(@Body() dto: OtpVerifyDto, @Req() req: AppRequest, @Res({ passthrough: true }) res: Response): Promise<CustomerLoginResponseDto> {
    const result = await this.auth.verifyOtp(dto, this.ctx(req));
    this.setRefreshCookie(res, result.tokens);
    return result;
  }

  @Public()
  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @ApiOperation({ summary: 'Rotate the refresh token and get a new access token' })
  @ApiEnvelope(AuthTokensDto)
  async refresh(@Body() dto: RefreshDto, @Req() req: AppRequest, @Res({ passthrough: true }) res: Response): Promise<AuthTokensDto> {
    const token = dto.refreshToken ?? (req.cookies?.[REFRESH_COOKIE] as string | undefined);
    const tokens = await this.auth.refresh(token, this.ctx(req));
    this.setRefreshCookie(res, tokens);
    return tokens;
  }

  @Public()
  @Post('logout')
  @HttpCode(HttpStatus.OK)
  @AnyAuthenticated()
  @ApiOperation({ summary: 'Revoke the current session' })
  @ApiEnvelope(MessageDto)
  async logout(@Body() dto: RefreshDto, @Req() req: AppRequest, @Res({ passthrough: true }) res: Response): Promise<MessageDto> {
    const token = dto.refreshToken ?? (req.cookies?.[REFRESH_COOKIE] as string | undefined);
    if (token) await this.auth.logoutByRefreshToken(token);
    res.clearCookie(REFRESH_COOKIE, this.cookieOptions());
    return { message: 'Logged out.' };
  }

  @Get('me')
  @AnyAuthenticated()
  @ApiOperation({ summary: 'The signed-in admin or customer' })
  @ApiEnvelope(MeResponseDto)
  me(@CurrentUser() user: Principal): Promise<MeResponseDto> {
    return this.auth.me(user);
  }

  private ctx(req: AppRequest): ClientContext {
    return { ip: req.ip, userAgent: req.headers['user-agent'] };
  }

  private cookieOptions(): CookieOptions {
    const secure = this.config.get('COOKIE_SECURE');
    return { httpOnly: true, secure, sameSite: secure ? 'none' : 'lax', path: `/${this.config.get('API_PREFIX')}/auth` };
  }

  private setRefreshCookie(res: Response, tokens: AuthTokensDto): void {
    res.cookie(REFRESH_COOKIE, tokens.refreshToken, { ...this.cookieOptions(), expires: tokens.refreshTokenExpiresAt });
  }
}
