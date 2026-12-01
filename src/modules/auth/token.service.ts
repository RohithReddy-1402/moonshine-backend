import { Injectable } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { createHash, randomBytes } from 'crypto';
import { Principal } from '../../common/types/principal';
import { AppConfig } from '../../config/app-config.service';
import { AuthTokensDto } from './dto/auth.dto';

@Injectable()
export class TokenService {
  constructor(
    private readonly jwt: JwtService,
    private readonly config: AppConfig,
  ) {}

  newRefreshToken(): { token: string; hash: string; expiresAt: Date } {
    const token = randomBytes(48).toString('base64url');
    const expiresAt = new Date(Date.now() + this.config.get('REFRESH_TTL_DAYS') * 86_400_000);
    return { token, hash: this.hash(token), expiresAt };
  }

  hash(token: string): string {
    return createHash('sha256').update(token).digest('hex');
  }

  async issue(principal: Principal, refreshToken: string, refreshExpiresAt: Date): Promise<AuthTokensDto> {
    const ttl = this.config.get('JWT_ACCESS_TTL_SECONDS');
    const accessToken = await this.jwt.signAsync({ ...principal }, { expiresIn: ttl });
    return { tokenType: 'Bearer', accessToken, accessTokenExpiresIn: ttl, refreshToken, refreshTokenExpiresAt: refreshExpiresAt };
  }
}
