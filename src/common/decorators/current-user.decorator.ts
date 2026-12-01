import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import { AppRequest } from '../types/request';
import { Principal } from '../types/principal';

export const CurrentUser = createParamDecorator(
  (_: unknown, ctx: ExecutionContext): Principal | undefined =>
    ctx.switchToHttp().getRequest<AppRequest>().user,
);

export const ClientIp = createParamDecorator(
  (_: unknown, ctx: ExecutionContext): string => ctx.switchToHttp().getRequest<AppRequest>().ip ?? 'unknown',
);
