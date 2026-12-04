export interface PriceQuote {
  /** Asset per 1 unit of fiat */
  assetPerFiat: number;
  /** Fiat per 1 asset */
  fiatPerAsset: number;
  fiatCurrency: string;
  fetchedAt: Date;
  source: string;
}

interface CmcQuoteResponse {
  data: Array<{
    id: number;
    symbol: string;
    quote: Array<{
      id: number; // CMC ID of the quote currency (e.g. 2781 = USD)
      symbol: string; // e.g. "USD"
      price: number;
      last_updated: string;
    }>;
  }>;
  status: {
    error_code: number;
    error_message: string | null;
  };
}

export type { CmcQuoteResponse };
