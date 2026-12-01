import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService, TokenExpiredError } from '@nestjs/jwt';
import { AdminRole } from '@prisma/client';
import { AUDIENCE, IS_OPTIONAL_AUTH, IS_PUBLIC, ROLES } from '../decorators/auth.decorators';
import { AppException } from '../exceptions/app.exception';
import { ErrorCode } from '../exceptions/error-codes';
import { AccessTokenPayload, PrincipalType } from '../types/principal';
import { AppRequest } from '../types/request';

@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly jwt: JwtService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    if (context.getType() !== 'http') return true;
    const targets = [context.getHandler(), context.getClass()];
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, targets);
    const isOptional = this.reflector.getAllAndOverride<boolean>(IS_OPTIONAL_AUTH, targets);
    const audience = this.reflector.getAllAndOverride<PrincipalType | undefined>(AUDIENCE, targets);
    const roles = this.reflector.getAllAndOverride<AdminRole[] | undefined>(ROLES, targets) ?? [];

    const req = context.switchToHttp().getRequest<AppRequest>();
    const token = this.extractToken(req);

    if (isPublic && !isOptional) return true;

    if (!token) {
      if (isOptional || isPublic) return true;
      throw AppException.unauthorized();
    }

    let payload: AccessTokenPayload;
    try {
      payload = await this.jwt.verifyAsync<AccessTokenPayload>(token);
    } catch (err) {
      if (isOptional) return true;
      if (err instanceof TokenExpiredError) {
        throw AppException.unauthorized('Your session has expired. Please refresh your token.', ErrorCode.TOKEN_EXPIRED);
      }
      throw AppException.unauthorized('Invalid access token.');
    }

    req.user = { sub: payload.sub, typ: payload.typ, role: payload.role, sid: payload.sid };

    if (audience && payload.typ !== audience) {
      throw AppException.forbidden(`This endpoint requires a ${audience} account.`);
    }
    if (roles.length && (!payload.role || !roles.includes(payload.role))) {
      throw AppException.forbidden();
    }
    return true;
  }

  private extractToken(req: AppRequest): string | undefined {
    const header = req.headers.authorization;
    if (!header) return undefined;
    const [scheme, value] = header.split(' ');
    return scheme?.toLowerCase() === 'bearer' && value ? value : undefined;
  }
}
