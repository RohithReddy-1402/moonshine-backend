import { ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { IsBoolean, IsOptional, IsString, Length, Matches } from 'class-validator';
import { PaginationQueryDto } from '../../../common/dto/pagination.dto';
import { Trim } from '../../../common/utils/transform.util';

export class AddressDto {
  id: string;
  label: string | null;
  line: string;
  city: string;
  state: string;
  pincode: string;
  isDefault: boolean;
}

export class CustomerDto {
  id: string;
  name: string;
  email: string | null;
  phone: string | null;
  createdAt: Date;
  addresses?: AddressDto[];
}

export class AdminCustomerDto extends CustomerDto {
  orderCount: number;
  totalSpent: number;
  lastOrderId: string | null;
  lastOrderAt: Date | null;
}

export class UpdateMeDto {
  @Trim()
  @IsString()
  @Length(2, 100)
  name: string;
}

export class CreateAddressDto {
  @IsOptional()
  @Trim()
  @IsString()
  @Length(1, 40)
  label?: string;

  @Trim()
  @IsString()
  @Length(5, 300)
  line: string;

  @Trim()
  @IsString()
  @Length(2, 100)
  city: string;

  @Trim()
  @IsString()
  @Length(2, 100)
  state: string;

  @Matches(/^\d{6}$/, { message: 'pincode must be a 6-digit PIN code' })
  pincode: string;

  @IsOptional()
  @IsBoolean()
  isDefault?: boolean;
}

export class UpdateAddressDto extends PartialType(CreateAddressDto) {}

export class AdminCustomerQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ description: 'Name, phone or email' })
  @IsOptional()
  @Trim()
  @IsString()
  @Length(1, 100)
  search?: string;
}
