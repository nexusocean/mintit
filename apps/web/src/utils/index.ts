export function formatAtomic(
  atomic: string,
  decimals: number,
  ticker: string,
): string {
  const divisor = Math.pow(10, decimals);
  const val = (Number(atomic) / divisor)
    .toFixed(decimals)
    .replace(/\.?0+$/, '');
  return `${val} ${ticker.toUpperCase()}`;
}

export function formatDate(iso: string) {
  return new Date(iso).toLocaleString(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
}

/**
 * Only allow same-app paths as a post-login destination, so `?next=` can't
 * be used to bounce the user to another site (e.g. `//evil.com`).
 */
export function safeNext(next: string | null): string {
  return next && next.startsWith('/') && !next.startsWith('//') ? next : '/';
}

/**
 * A decimal amount ("1.5") in atomic units ("1500000000000" at 12 decimals),
 * done on the digits so nothing is lost to floating point. Null when the input
 * isn't a positive amount with at most `decimals` places.
 */
export function toAtomic(value: string, decimals: number): string | null {
  const match = /^(\d*)(?:\.(\d*))?$/.exec(value.trim());
  if (!match || (!match[1] && !match[2])) return null;
  const [, whole = '', frac = ''] = match;
  if (frac.length > decimals) return null;
  const atomic = (whole + frac.padEnd(decimals, '0')).replace(/^0+/, '');
  return atomic || null;
}

/** Atomic units back to a decimal string, without trailing zeros. */
export function fromAtomic(atomic: string, decimals: number): string {
  const padded = atomic.padStart(decimals + 1, '0');
  const whole = padded.slice(0, padded.length - decimals);
  const frac = padded.slice(padded.length - decimals).replace(/0+$/, '');
  return frac ? `${whole}.${frac}` : whole;
}
