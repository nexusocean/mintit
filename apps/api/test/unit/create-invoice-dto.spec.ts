import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { CreateInvoiceDto } from '../../src/invoices/dto/create-invoice.dto';

const errorsFor = async (body: Record<string, unknown>) =>
  (await validate(plainToInstance(CreateInvoiceDto, body))).flatMap((e) =>
    Object.values(e.constraints ?? {}),
  );

const ONE_OF = 'Exactly one of [fiatAmount, amountAtomic] must be provided';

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

  describe('returnUrl', () => {
    const base = { chain: 'xmr', fiatAmount: 1 };

    it('accepts it omitted', async () => {
      expect(await errorsFor(base)).toEqual([]);
    });

    it.each([
      'https://merchant.example.com/orders/42?paid=1',
      'http://localhost:3000/thanks',
      'http://merchantxyz.onion/thanks',
    ])('accepts %s', async (returnUrl) => {
      expect(await errorsFor({ ...base, returnUrl })).toEqual([]);
    });

    it.each([
      'merchant.example.com',
      'javascript:alert(1)',
      'ftp://merchant.example.com',
      'not a url',
    ])('rejects %s', async (returnUrl) => {
      expect(await errorsFor({ ...base, returnUrl })).toContain(
        'returnUrl must be a URL address',
      );
    });

    it('rejects one over 2048 characters', async () => {
      const returnUrl = `https://merchant.example.com/${'a'.repeat(2048)}`;
      expect(await errorsFor({ ...base, returnUrl })).toContain(
        'returnUrl must be shorter than or equal to 2048 characters',
      );
    });
  });
});
