import { Injectable } from '@nestjs/common';
import { AdminUser } from '@prisma/client';
import argon2 from 'argon2';
import { AppException } from '../../common/exceptions/app.exception';
import { ErrorCode } from '../../common/exceptions/error-codes';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import { AdminUserDto, ChangePasswordDto, CreateAdminUserDto, UpdateAdminUserDto } from './dto/admin-user.dto';

export const hashPassword = (password: string): Promise<string> =>
  argon2.hash(password, { type: argon2.argon2id, memoryCost: 19_456, timeCost: 2, parallelism: 1 });

@Injectable()
export class AdminUsersService {
  constructor(private readonly prisma: PrismaService) {}

  async list(): Promise<AdminUserDto[]> {
    const rows = await this.prisma.adminUser.findMany({ orderBy: { createdAt: 'asc' } });
    return rows.map(toDto);
  }

  async create(dto: CreateAdminUserDto): Promise<AdminUserDto> {
    const exists = await this.prisma.adminUser.findUnique({ where: { email: dto.email } });
    if (exists) throw AppException.conflict(`An admin with ${dto.email} already exists.`);
    const row = await this.prisma.adminUser.create({
      data: { email: dto.email, name: dto.name, role: dto.role, passwordHash: await hashPassword(dto.password) },
    });
    return toDto(row);
  }

  async update(id: string, dto: UpdateAdminUserDto, actorId: string): Promise<AdminUserDto> {
    const target = await this.prisma.adminUser.findUnique({ where: { id } });
    if (!target) throw AppException.notFound('Admin user', id);
    const demoting = target.role === 'OWNER' && ((dto.role && dto.role !== 'OWNER') || dto.isActive === false);
    if (demoting) {
      const owners = await this.prisma.adminUser.count({ where: { role: 'OWNER', isActive: true } });
      if (owners <= 1) throw AppException.conflict('There must be at least one active owner.');
    }
    if (id === actorId && dto.isActive === false) throw AppException.badRequest('You cannot deactivate your own account.');
    const row = await this.prisma.adminUser.update({
      where: { id },
      data: {
        ...(dto.name !== undefined ? { name: dto.name } : {}),
        ...(dto.role !== undefined ? { role: dto.role } : {}),
        ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
        ...(dto.password ? { passwordHash: await hashPassword(dto.password) } : {}),
      },
    });
    if (dto.isActive === false || dto.password || dto.role) await this.revokeSessions(id);
    return toDto(row);
  }

  async changeOwnPassword(id: string, dto: ChangePasswordDto): Promise<void> {
    const admin = await this.prisma.adminUser.findUniqueOrThrow({ where: { id } });
    if (!(await argon2.verify(admin.passwordHash, dto.currentPassword))) {
      throw AppException.unauthorized('Current password is incorrect.', ErrorCode.INVALID_CREDENTIALS);
    }
    await this.prisma.adminUser.update({ where: { id }, data: { passwordHash: await hashPassword(dto.newPassword) } });
    await this.revokeSessions(id);
  }

  private async revokeSessions(adminId: string): Promise<void> {
    await this.prisma.session.updateMany({ where: { adminId, revokedAt: null }, data: { revokedAt: new Date() } });
  }
}

function toDto(a: AdminUser): AdminUserDto {
  return { id: a.id, email: a.email, name: a.name, role: a.role, isActive: a.isActive, lastLoginAt: a.lastLoginAt, createdAt: a.createdAt };
}
