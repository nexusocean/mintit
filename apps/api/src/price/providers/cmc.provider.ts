import { Injectable } from '@nestjs/common';
import { HttpService } from '@nestjs/axios';
import { ConfigService } from '@nestjs/config';
import { firstValueFrom } from 'rxjs';
import type { EnvironmentVariables } from '../../config/env.validation';
import type { RateProvider } from '../rate-provider.interface';
import { CmcQuoteResponse } from '../price.types';
import { Currency } from '@mintit/types';

// CoinMarketCap's own IDs for the quote currencies.
const CMC_FIAT_IDS: Record<Currency, number> = {
  [Currency.Usd]: 2781,
  [Currency.Eur]: 2790,
};

@Injectable()
export class CmcRateProvider implements RateProvider {
  readonly source = 'coinmarketcap';

  constructor(
    private readonly http: HttpService,
    private readonly config: ConfigService<EnvironmentVariables, true>,
  ) {}

  async getRate(asset: string, fiat: string): Promise<number> {
    const assetId = 328; // Monero
    const fiatId = CMC_FIAT_IDS[fiat.toUpperCase() as Currency];
    if (asset.toUpperCase() !== 'XMR' || fiatId === undefined) {
      throw new Error(
        `Unsupported pair ${asset}/${fiat}; only XMR/USD and XMR/EUR are configured`,
      );
    }

    const apiKey = this.config.get('CMC_API_KEY', { infer: true });
    const baseUrl = 'https://pro-api.coinmarketcap.com';
    const url = `${baseUrl}/v3/cryptocurrency/quotes/latest`;

    const response = await firstValueFrom(
      this.http.get<CmcQuoteResponse>(url, {
        headers: { 'X-CMC_PRO_API_KEY': apiKey, Accept: 'application/json' },
        params: { id: String(assetId), convert_id: String(fiatId) },
      }),
    );

    const body = response.data;
    if (Number(body.status.error_code) !== 0) {
      throw new Error(
        `CMC error ${body.status.error_code}: ${body.status.error_message}`,
      );
    }
    const entry = body.data?.find((c) => c.id === assetId);
    if (!entry) {
      throw new Error(`${asset} not found in CMC response`);
    }
    const quote = entry.quote?.find((q) => q.id === fiatId);
    if (!quote || typeof quote.price !== 'number' || quote.price <= 0) {
      throw new Error(`Quote for ${fiat} missing or invalid`);
    }
    return quote.price;
  }
}
