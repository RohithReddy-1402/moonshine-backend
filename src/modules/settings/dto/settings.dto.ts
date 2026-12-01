import { ApiProperty, PartialType } from '@nestjs/swagger';
import { IsEmail, IsNumber, IsOptional, IsString, IsUrl, Length, Max, Min, ValidateIf } from 'class-validator';
import { Trim } from '../../../common/utils/transform.util';

export class StoreSettingsDto {
  @ApiProperty({ example: 'The Little Cozy Moonshine' })
  businessName: string;
  tagline: string;
  email: string;
  phone: string;
  whatsapp: string;
  instagram: string;
  currency: string;
  currencySymbol: string;
  address: string;
  @ApiProperty({ example: 1000, description: 'Rupees' })
  freeShippingThreshold: number;
  @ApiProperty({ example: 70, description: 'Rupees' })
  defaultShippingFee: number;
  updatedAt: Date;
}

export class UpdateSettingsBaseDto {
  @Trim()
  @IsString()
  @Length(2, 120)
  businessName: string;

  @Trim()
  @IsString()
  @Length(0, 200)
  tagline: string;

  @IsEmail()
  email: string;

  @Trim()
  @IsString()
  @Length(8, 20)
  phone: string;

  @Trim()
  @IsString()
  @Length(8, 20)
  whatsapp: string;

  @IsOptional()
  @ValidateIf((o: UpdateSettingsBaseDto) => Boolean(o.instagram))
  @IsUrl({ require_protocol: true })
  instagram: string;

  @Trim()
  @IsString()
  @Length(0, 300)
  address: string;

  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(1_000_000)
  freeShippingThreshold: number;

  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(100_000)
  defaultShippingFee: number;
}

export class UpdateSettingsDto extends PartialType(UpdateSettingsBaseDto) {}
