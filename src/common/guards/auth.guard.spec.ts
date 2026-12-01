import { ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { AUDIENCE, IS_PUBLIC, ROLES } from '../decorators/auth.decorators';
import { AuthGuard } from './auth.guard';

const secret = 'test-secret-test-secret-test-secret';

function ctx(meta: Record<string, unknown>, authorization?: string): { context: ExecutionContext; req: Record<string, unknown> } {
  const req: Record<string, unknown> = { headers: authorization ? { authorization } : {} };
  const handler = () => undefined;
  Reflect.defineMetadata(IS_PUBLIC, meta[IS_PUBLIC], handler);
  Reflect.defineMetadata(AUDIENCE, meta[AUDIENCE], handler);
  Reflect.defineMetadata(ROLES, meta[ROLES], handler);
  const context = {
    getType: () => 'http',
    getHandler: () => handler,
    getClass: () => class {},
    switchToHttp: () => ({ getRequest: () => req }),
  } as unknown as ExecutionContext;
  return { context, req };
}

describe('AuthGuard', () => {
  const jwt = new JwtService({ secret });
  const guard = new AuthGuard(new Reflector(), jwt);

  it('lets public routes through without a token', async () => {
    await expect(guard.canActivate(ctx({ [IS_PUBLIC]: true }).context)).resolves.toBe(true);
  });

  it('rejects private routes without a token', async () => {
    await expect(guard.canActivate(ctx({}).context)).rejects.toThrow('Authentication is required.');
  });

  it('rejects a customer token on an admin route', async () => {
    const token = await jwt.signAsync({ sub: 'c1', typ: 'customer', sid: 's1' });
    await expect(guard.canActivate(ctx({ [AUDIENCE]: 'admin' }, `Bearer ${token}`).context)).rejects.toThrow(/admin account/);
  });

  it('enforces roles', async () => {
    const staff = await jwt.signAsync({ sub: 'a1', typ: 'admin', role: 'STAFF', sid: 's1' });
    await expect(guard.canActivate(ctx({ [AUDIENCE]: 'admin', [ROLES]: ['OWNER'] }, `Bearer ${staff}`).context)).rejects.toThrow(/permission/);
    const owner = await jwt.signAsync({ sub: 'a2', typ: 'admin', role: 'OWNER', sid: 's2' });
    const { context, req } = ctx({ [AUDIENCE]: 'admin', [ROLES]: ['OWNER'] }, `Bearer ${owner}`);
    await expect(guard.canActivate(context)).resolves.toBe(true);
    expect(req.user).toMatchObject({ sub: 'a2', typ: 'admin', role: 'OWNER' });
  });
});
