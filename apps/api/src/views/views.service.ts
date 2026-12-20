import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { formatFiat } from '@mintit/types';
import { Invoice } from '../invoices/schemas/invoice.entity';
import { PublicInvoiceResponseDto } from './dto/invoice.dto';
import { PublicInvoiceStatusDto } from './dto/status.dto';

@Injectable()
export class ViewsService {
  constructor(
    @InjectRepository(Invoice)
    private readonly invoiceRepo: Repository<Invoice>,
  ) {}

  async getInvoice(publicId: string): Promise<PublicInvoiceResponseDto | null> {
    const doc = await this.invoiceRepo.findOne({ where: { publicId } });
    if (!doc) return null;

    return {
      publicId: doc.publicId,
      chain: doc.chain,
      asset: doc.asset,
      assetDecimals: doc.assetDecimals,
      address: doc.address,
      amountAtomic: doc.amountAtomic,
      amountFormatted: this.formatAtomic(
        doc.amountAtomic,
        doc.assetDecimals,
        doc.asset,
        6,
      ),
      amountFiat: formatFiat(doc.amountFiat, doc.fiatCurrency),
      fiatCurrency: doc.fiatCurrency,
      rate: doc.rate,
      fiatPerAsset: this.formatFiatPerAsset(doc.rate, doc.fiatCurrency),
      status: doc.status,
      confirmations: doc.confirmations,
      confirmationsRequired: doc.confirmationsRequired,
      receivedAtomic: doc.receivedAtomic,
      expiresAt: this.formatDate(doc.expiresAt),
      expiresAtIso: doc.expiresAt.toISOString(),
      memo: doc.memo,
      returnUrl: doc.returnUrl,
    };
  }

  async getStatus(publicId: string): Promise<PublicInvoiceStatusDto | null> {
    const doc = await this.invoiceRepo.findOne({
      where: { publicId },
      select: [
        'status',
        'confirmations',
        'confirmationsRequired',
        'receivedAtomic',
      ],
    });
    if (!doc) return null;

    return {
      status: doc.status,
      confirmations: doc.confirmations,
      confirmationsRequired: doc.confirmationsRequired,
      receivedAtomic: doc.receivedAtomic,
    };
  }

  private formatAtomic(
    atomic: string,
    decimals: number,
    _ticker: string,
    displayDecimals = 2,
  ): string {
    const divisor = Math.pow(10, decimals);
    const value = Number(atomic) / divisor;
    const scale = Math.pow(10, displayDecimals);
    const rounded = Math.ceil(value * scale) / scale;

    let val = rounded.toFixed(displayDecimals);
    // trim trailing zeros but stop at minDecimals
    if (val.includes('.')) {
      val = val.replace(/0+$/, '');
      const [whole, frac = ''] = val.split('.');
      val =
        frac.length < displayDecimals
          ? `${whole}.${frac.padEnd(displayDecimals, '0')}`
          : val.replace(/\.$/, '');
    }

    return val;
  }

  // Server-side the visitor's time zone is unknown, so render UTC explicitly;
  // checkout.js swaps in the visitor's local time when JS is available.
  private formatDate(date: Date) {
    // dateStyle/timeStyle can't be combined with timeZoneName, so spell out
    // the parts (same format checkout.js uses).
    return date.toLocaleString('en-US', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
      timeZone: 'UTC',
      timeZoneName: 'short',
    });
  }

  // Stored rate is asset per 1 fiat unit; customers expect the inverse
  // ("1 XMR = $320.45").
  private formatFiatPerAsset(assetPerFiat: number, currency: string): string {
    return assetPerFiat > 0 ? formatFiat(1 / assetPerFiat, currency) : '–';
  }
}
