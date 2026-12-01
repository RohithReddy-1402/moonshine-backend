import { AdminRole } from '@prisma/client';

export type PrincipalType = 'admin' | 'customer';

export interface Principal {
  sub: string;
  typ: PrincipalType;
  role?: AdminRole;
  sid: string;
}

export interface AccessTokenPayload extends Principal {
  iat?: number;
  exp?: number;
}
