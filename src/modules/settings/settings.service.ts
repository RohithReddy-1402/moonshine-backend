import { Injectable } from '@nestjs/common';
import { StoreSettings } from '@prisma/client';
import { toPaise, toRupees } from '../../common/utils/money.util';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import { StoreSettingsDto, UpdateSettingsDto } from './dto/settings.dto';

const DEFAULTS = {
  businessName: 'The Little Cozy Moonshine',
  tagline: 'Handcrafted Candles & Artistic Resin Creations',
  email: 'hello@example.com',
  phone: '0000000000',
  whatsapp: '0000000000',
  freeShippingThresholdPaise: 100_000,
  defaultShippingFeePaise: 7_000,
};

@Injectable()
export class SettingsService {
  private cache?: { value: StoreSettings; at: number };

  constructor(private readonly prisma: PrismaService) {}

  async getRaw(): Promise<StoreSettings> {
    if (this.cache && Date.now() - this.cache.at < 30_000) return this.cache.value;
    const value = await this.prisma.storeSettings.upsert({ where: { id: 1 }, update: {}, create: { id: 1, ...DEFAULTS } });
    this.cache = { value, at: Date.now() };
    return value;
  }

  async get(): Promise<StoreSettingsDto> {
    return this.toDto(await this.getRaw());
  }

  async update(dto: UpdateSettingsDto): Promise<StoreSettingsDto> {
    await this.getRaw();
    const { freeShippingThreshold, defaultShippingFee, instagram, ...rest } = dto;
    const value = await this.prisma.storeSettings.update({
      where: { id: 1 },
      data: {
        ...rest,
        ...(instagram !== undefined ? { instagram: instagram ?? '' } : {}),
        ...(freeShippingThreshold !== undefined ? { freeShippingThresholdPaise: toPaise(freeShippingThreshold) } : {}),
        ...(defaultShippingFee !== undefined ? { defaultShippingFeePaise: toPaise(defaultShippingFee) } : {}),
      },
    });
    this.cache = { value, at: Date.now() };
    return this.toDto(value);
  }

  shippingFor(subtotalPaise: number, settings: StoreSettings): number {
    if (subtotalPaise <= 0) return 0;
    return subtotalPaise >= settings.freeShippingThresholdPaise ? 0 : settings.defaultShippingFeePaise;
  }

  private toDto(s: StoreSettings): StoreSettingsDto {
    return {
      businessName: s.businessName,
      tagline: s.tagline,
      email: s.email,
      phone: s.phone,
      whatsapp: s.whatsapp,
      instagram: s.instagram,
      currency: s.currency,
      currencySymbol: s.currencySymbol,
      address: s.address,
      freeShippingThreshold: toRupees(s.freeShippingThresholdPaise),
      defaultShippingFee: toRupees(s.defaultShippingFeePaise),
      updatedAt: s.updatedAt,
    };
  }
}
