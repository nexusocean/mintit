import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { Chain } from '@mintit/types';
import {
  IsBoolean,
  IsEnum,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateIf,
} from 'class-validator';
import { ExactlyOneOf } from '../../invoices/dto/create-invoice.dto';

export const MAX_PRICE_FIAT = 1_000_000;

// A positive integer string, at most 30 digits (10^18 XMR in piconero).
const ATOMIC = /^[1-9][0-9]{0,29}$/;
const ATOMIC_MESSAGE = 'priceAtomic must be a positive integer string';

const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

export class CategoryResponseDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ example: 'Stickers' })
  name!: string;

  @ApiProperty({ example: 4, description: 'Items in this category' })
  itemCount!: number;

  @ApiProperty()
  createdAt!: Date;
}

export class SaveCategoryDto {
  @ApiProperty({ example: 'Stickers', maxLength: 80 })
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(80)
  name!: string;
}

export class ItemCategoryDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ example: 'Stickers' })
  name!: string;
}

export class ItemResponseDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ example: 'Monero sticker pack' })
  name!: string;

  @ApiProperty({ nullable: true, type: String })
  description!: string | null;

  @ApiProperty({
    example: 4.99,
    nullable: true,
    type: Number,
    description: 'Price in USD. Null when priced in atomic units.',
  })
  priceFiat!: number | null;

  @ApiProperty({ example: 'USD' })
  fiatCurrency!: string;

  @ApiProperty({
    example: '1500000000000',
    nullable: true,
    type: String,
    description:
      'Price in atomic units of the chain asset. Null when priced in USD.',
  })
  priceAtomic!: string | null;

  @ApiProperty({
    enum: Chain,
    nullable: true,
    description: 'Set with priceAtomic',
  })
  chain!: Chain | null;

  @ApiProperty({
    example: 12,
    nullable: true,
    type: Number,
    description: 'Decimals of the chain asset. Set with priceAtomic.',
  })
  assetDecimals!: number | null;

  @ApiProperty({ type: ItemCategoryDto, nullable: true })
  category!: ItemCategoryDto | null;

  @ApiProperty({ description: 'Inactive items are hidden from sale' })
  active!: boolean;

  @ApiProperty()
  createdAt!: Date;

  @ApiProperty()
  updatedAt!: Date;
}

export class CreateItemDto {
  @ApiProperty({ example: 'Monero sticker pack', maxLength: 120 })
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  name!: string;

  @ApiPropertyOptional({ maxLength: 500, nullable: true, type: String })
  @Transform(trim)
  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string | null;

  @ApiPropertyOptional({
    example: 4.99,
    description:
      'Price in USD. Exactly one of priceFiat or priceAtomic must be provided.',
    minimum: 0.01,
  })
  @ExactlyOneOf(['priceFiat', 'priceAtomic'], {
    message: 'Exactly one of [priceFiat, priceAtomic] must be provided',
  })
  // Also validated when neither price is sent: ValidateIf skips every
  // decorator on the property, ExactlyOneOf included.
  @ValidateIf((o) => o.priceFiat !== undefined || o.priceAtomic === undefined)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.01)
  @Max(MAX_PRICE_FIAT)
  priceFiat?: number;

  @ApiPropertyOptional({
    example: '1500000000000',
    description:
      'Price in atomic units (piconero for XMR, 1 XMR = 10^12). Requires chain.',
  })
  @ValidateIf((o) => o.priceAtomic !== undefined)
  @IsString()
  @Matches(ATOMIC, { message: ATOMIC_MESSAGE })
  priceAtomic?: string;

  @ApiPropertyOptional({
    enum: Chain,
    description: 'Chain of priceAtomic. Required with it, not allowed without.',
  })
  @ValidateIf((o) => o.priceAtomic !== undefined || o.chain !== undefined)
  @IsEnum(Chain)
  chain?: Chain;

  @ApiPropertyOptional({
    format: 'uuid',
    nullable: true,
    type: String,
    description: 'Omit or null for an uncategorized item',
  })
  @IsOptional()
  @IsUUID()
  categoryId?: string | null;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  active?: boolean;
}

/**
 * Every field optional; send null to clear description or categoryId. A new
 * price replaces the old one, in whichever unit it's given.
 */
export class UpdateItemDto {
  @ApiPropertyOptional({ maxLength: 120 })
  @Transform(trim)
  @ValidateIf((o) => o.name !== undefined)
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  name?: string;

  @ApiPropertyOptional({ maxLength: 500, nullable: true, type: String })
  @Transform(trim)
  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string | null;

  @ApiPropertyOptional({
    example: 4.99,
    minimum: 0.01,
    description: 'Switches the item to a USD price. Not with priceAtomic.',
  })
  @ValidateIf((o) => o.priceFiat !== undefined)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.01)
  @Max(MAX_PRICE_FIAT)
  priceFiat?: number;

  @ApiPropertyOptional({
    example: '1500000000000',
    description:
      'Switches the item to an atomic-unit price. Requires chain; not with priceFiat.',
  })
  @ValidateIf((o) => o.priceAtomic !== undefined)
  @IsString()
  @Matches(ATOMIC, { message: ATOMIC_MESSAGE })
  priceAtomic?: string;

  @ApiPropertyOptional({
    enum: Chain,
    description: 'Required with priceAtomic',
  })
  @ValidateIf((o) => o.priceAtomic !== undefined || o.chain !== undefined)
  @IsEnum(Chain)
  chain?: Chain;

  @ApiPropertyOptional({ format: 'uuid', nullable: true, type: String })
  @IsOptional()
  @IsUUID()
  categoryId?: string | null;

  @ApiPropertyOptional()
  @ValidateIf((o) => o.active !== undefined)
  @IsBoolean()
  active?: boolean;
}

export class ItemListQueryDto {
  @ApiPropertyOptional({
    description:
      'Filter by category ID, or "none" for uncategorized items. Omit for all.',
  })
  @IsOptional()
  @ValidateIf((o) => o.categoryId !== 'none')
  @IsUUID()
  categoryId?: string;
}
