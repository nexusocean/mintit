import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { CreateInvoiceDto } from '../../src/invoices/dto/create-invoice.dto';

const errorsFor = async (body: Record<string, unknown>) =>
  (await validate(plainToInstance(CreateInvoiceDto, body))).flatMap((e) =>
    Object.values(e.constraints ?? {}),
  );

const ONE_OF =
  'Exactly one of [fiatAmount, amountAtomic, itemId] must be provided';
const ITEM_ID = '3f2b8c1e-6d4a-4b9e-8f0a-1c2d3e4f5a6b';

describe('CreateInvoiceDto', () => {
  it('accepts a fiat amount', async () => {
    expect(await errorsFor({ chain: 'xmr', fiatAmount: 1 })).toEqual([]);
  });

  it('accepts an atomic amount', async () => {
    expect(await errorsFor({ chain: 'xmr', amountAtomic: '1000' })).toEqual([]);
  });

  it('rejects neither amount', async () => {
    expect(await errorsFor({ chain: 'xmr' })).toContain(ONE_OF);
  });

  it('rejects both amounts', async () => {
    expect(
      await errorsFor({ chain: 'xmr', fiatAmount: 1, amountAtomic: '1000' }),
    ).toContain(ONE_OF);
  });

  it('accepts an item instead of an amount', async () => {
    expect(await errorsFor({ chain: 'xmr', itemId: ITEM_ID })).toEqual([]);
  });

  it('rejects an item with an amount', async () => {
    expect(
      await errorsFor({ chain: 'xmr', itemId: ITEM_ID, fiatAmount: 1 }),
    ).toContain(ONE_OF);
    expect(
      await errorsFor({ chain: 'xmr', itemId: ITEM_ID, amountAtomic: '1' }),
    ).toContain(ONE_OF);
  });

  it('rejects a non-UUID item ID', async () => {
    expect(await errorsFor({ chain: 'xmr', itemId: 'pack' })).toContain(
      'itemId must be a UUID',
    );
  });

  describe('publicId', () => {
    const UUID_ERROR = 'publicId must be a UUID';

    it('accepts a UUID v4', async () => {
      expect(
        await errorsFor({
          chain: 'xmr',
          fiatAmount: 1,
          publicId: 'f47ac10b-58cc-4372-a567-0e02b2c3d479',
        }),
      ).toEqual([]);
    });

    it('accepts it omitted or null', async () => {
      expect(await errorsFor({ chain: 'xmr', fiatAmount: 1 })).toEqual([]);
      expect(
        await errorsFor({ chain: 'xmr', fiatAmount: 1, publicId: null }),
      ).toEqual([]);
    });

    it('rejects a non-UUID', async () => {
      expect(
        await errorsFor({ chain: 'xmr', fiatAmount: 1, publicId: 'order-42' }),
      ).toContain(UUID_ERROR);
    });

    it('rejects a UUID that is not v4', async () => {
      expect(
        await errorsFor({
          chain: 'xmr',
          fiatAmount: 1,
          publicId: 'a8098c1a-f86e-11da-bd1a-00112444be1e', // v1
        }),
      ).toContain(UUID_ERROR);
    });
  });
});
