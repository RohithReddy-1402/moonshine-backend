import { applyDecorators, SetMetadata } from '@nestjs/common';
import { ApiBearerAuth, ApiForbiddenResponse, ApiUnauthorizedResponse } from '@nestjs/swagger';
import { AdminRole } from '@prisma/client';
import { PrincipalType } from '../types/principal';

export const IS_PUBLIC = 'auth:public';
export const IS_OPTIONAL_AUTH = 'auth:optional';
export const AUDIENCE = 'auth:audience';
export const ROLES = 'auth:roles';

export const Public = () => SetMetadata(IS_PUBLIC, true);

export const OptionalAuth = () =>
  applyDecorators(SetMetadata(IS_OPTIONAL_AUTH, true), ApiBearerAuth('customer-jwt'));

export const AdminOnly = (...roles: AdminRole[]) =>
  applyDecorators(
    SetMetadata(AUDIENCE, 'admin' satisfies PrincipalType),
    SetMetadata(ROLES, roles),
    ApiBearerAuth('admin-jwt'),
    ApiUnauthorizedResponse({ description: 'Missing or invalid admin token' }),
    ApiForbiddenResponse({ description: 'Insufficient role' }),
  );

export const CustomerOnly = () =>
  applyDecorators(
    SetMetadata(AUDIENCE, 'customer' satisfies PrincipalType),
    ApiBearerAuth('customer-jwt'),
    ApiUnauthorizedResponse({ description: 'Missing or invalid customer token' }),
  );

export const AnyAuthenticated = () =>
  applyDecorators(ApiBearerAuth('admin-jwt'), ApiBearerAuth('customer-jwt'));
