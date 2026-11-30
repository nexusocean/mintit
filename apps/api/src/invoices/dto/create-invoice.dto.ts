import {
  IsString,
  IsInt,
  IsUrl,
  IsNumber,
  Min,
  MaxLength,
  IsObject,
  Matches,
  IsEnum,
  ValidateIf,
  registerDecorator,
  ValidationOptions,
  ValidationArguments,
  IsUUID,
  IsOptional,
} from 'class-validator';
import { ApiPropertyOptional, ApiProperty } from '@nestjs/swagger';
import { Chain } from '@mintit/types';

export function ExactlyOneOf(
  peers: string[],
  validationOptions?: ValidationOptions,
) {
  return function (object: object, propertyName: string) {
    registerDecorator({
      name: 'exactlyOneOf',
      // eslint-disable-next-line @typescript-eslint/no-unsafe-function-type
      target: (object as { constructor: Function }).constructor,
      propertyName,
      constraints: peers,
      options: validationOptions,
      validator: {
        validate(_value: unknown, args: ValidationArguments) {
          const obj = args.object as Record<string, unknown>;
          const presentCount = args.constraints.filter(
            (key) => obj[key] !== undefined && obj[key] !== null,
          ).length;
          return presentCount === 1;
        },
        defaultMessage(args: ValidationArguments) {
          return `Exactly one of [${args.constraints.join(', ')}] must be provided`;
        },
      },
    });
  };
}

export class CreateInvoiceDto {
  @ApiPropertyOptional({
    example: 'f47ac10b-58cc-4372-a567-0e02b2c3d479',
    description:
      'Returns the existing invoice if found, else creates one. Generated if omitted.',
    format: 'uuid',
    nullable: true,
  })
  @IsOptional()
  @IsUUID('4')
  publicId?: string;

  @ApiProperty({
    example: Chain.Xmr,
    description: 'Chain to create the invoice on',
    enum: Chain,
  })
  @IsEnum(Chain)
  chain!: Chain;

  @ApiPropertyOptional({
    example: 19.99,
    description:
      'Amount in fiat (USD). Exactly one of fiatAmount, amountAtomic or itemId must be provided. The fiat equivalent is always recorded on the invoice.',
  })
  @ExactlyOneOf(['fiatAmount', 'amountAtomic', 'itemId'], {
    message:
      'Exactly one of [fiatAmount, amountAtomic, itemId] must be provided',
  })
  // ValidateIf skips every decorator on the property, ExactlyOneOf
  // included, so this also runs when fiatAmount is absent but the other two
  // aren't exactly one (both sent, or neither).
  @ValidateIf(
    (o) =>
      o.fiatAmount !== undefined ||
      [o.amountAtomic, o.itemId].filter((v) => v !== undefined).length !== 1,
  )
  @IsNumber()
  @Min(0.01)
  fiatAmount?: number;

  @ApiPropertyOptional({
    example: '123456789012',
    description:
      'Amount in atomic units (string, BigInt-compatible). Exactly one of fiatAmount, amountAtomic or itemId must be provided. The USD fiat equivalent is recorded on the invoice at creation time. Piconero for XMR (1 XMR = 10^12).',
  })
  @ValidateIf((o) => o.amountAtomic !== undefined)
  @IsString()
  @Matches(/^[1-9][0-9]*$/, {
    message: 'amountAtomic must be a positive integer string',
  })
  amountAtomic?: string;

  @ApiPropertyOptional({
    example: '3f2b8c1e-6d4a-4b9e-8f0a-1c2d3e4f5a6b',
    format: 'uuid',
    description:
      'Price the invoice from this active catalog item, in whichever unit the item is priced. ' +
      'Exactly one of fiatAmount, amountAtomic or itemId must be provided. An item priced in ' +
      'atomic units must be on the requested chain.',
  })
  @ValidateIf((o) => o.itemId !== undefined)
  @IsUUID()
  itemId?: string;

  @ApiPropertyOptional({
    example: 1200,
    description: 'Expiry in seconds (default 20 min)',
    minimum: 60,
  })
  @ValidateIf((o) => o.expiresInSeconds !== undefined)
  @IsInt()
  @Min(60)
  expiresInSeconds?: number;

  @ApiPropertyOptional({
    example: 3,
    description:
      'Override confirmations required. Defaults to the chain settings value.',
    minimum: 1,
  })
  @ValidateIf((o) => o.confirmationsRequired !== undefined)
  @IsInt()
  @Min(1)
  confirmationsRequired?: number;

  @ApiPropertyOptional({
    example: 'https://webhook.site/xmr/hook',
    description: 'Webhook callback URL',
  })
  @ValidateIf((o) => o.webhookUrl !== undefined)
  @IsUrl({ require_tld: false, require_protocol: true })
  webhookUrl?: string;

  @ApiPropertyOptional({
    example: { orderId: 'ORD-1234' },
    type: 'object',
    additionalProperties: true,
  })
  @ValidateIf((o) => o.metadata !== undefined)
  @IsObject()
  metadata?: Record<string, unknown>;

  @ApiPropertyOptional({
    example: 'Invoice #1042 for consulting services',
    description: 'Payer-facing note shown on the hosted checkout page',
    maxLength: 280,
  })
  @ValidateIf((o) => o.memo !== undefined)
  @IsString()
  @MaxLength(280)
  memo?: string;
}
