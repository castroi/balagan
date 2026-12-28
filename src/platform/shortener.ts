import { createService } from './shorteners/service';
import { viaServer } from './shorteners/via-server';

/**
 * A link-shortening service. The app talks only to this interface, so the
 * service can be replaced by writing another provider and changing `SHORTENER`.
 */
export interface ShortenerProvider {
  /** The service's name, shown to the parent (e.g. "tny.lv"). */
  readonly name: string;
  /** Returns the short link, or throws. The link must stop working at `expiresAt`. */
  shorten(longUrl: string, expiresAt: Date, signal: AbortSignal): Promise<string>;
  /** True when pasted text is one of this service's short links. */
  isShortLink(text: string): boolean;
}

export interface ShortLink {
  url: string;
  expiresAt: Date;
}

/** The provider the app uses: the server function, with the service from `shorteners/service.ts`. */
export const SHORTENER: ShortenerProvider = viaServer(createService());

/** A short link stops working this many days after it is made, unless the parent chooses otherwise. */
export const SHORT_LINK_DAYS = 7;
/** The most days the parent can choose (the server's limit, `MAX_EXPIRY_DAYS`, is a day more). */
export const MAX_SHORT_LINK_DAYS = 30;
/** Give up on the service after this long; the full link still works. */
export const SHORTEN_TIMEOUT_MS = 8000;

/** The number of days typed by the parent, or null unless it's a whole number from 1 to `MAX_SHORT_LINK_DAYS`. */
export function parseShortLinkDays(text: string): number | null {
  if (!/^\d+$/.test(text.trim())) return null;
  const days = Number(text);
  return days >= 1 && days <= MAX_SHORT_LINK_DAYS ? days : null;
}

export function expiryFrom(now: Date, days = SHORT_LINK_DAYS): Date {
  return new Date(now.getTime() + days * 24 * 60 * 60 * 1000);
}

/**
 * The link with `?s=<time>` added (the app ignores it). Services return the
 * existing short link for a link they already have, with its old expiry; the
 * marker makes every request new, so the expiry shown is the real one.
 */
export function uniqueLink(longUrl: string, now: Date): string {
  const url = new URL(longUrl);
  url.searchParams.set('s', now.getTime().toString(36));
  return url.href;
}

/** Shortens a link, expiring `days` from `now`; throws on failure or timeout. */
export async function createShortLink(
  longUrl: string,
  days: number = SHORT_LINK_DAYS,
  provider: ShortenerProvider = SHORTENER,
  now: Date = new Date(),
  timeoutMs: number = SHORTEN_TIMEOUT_MS,
): Promise<ShortLink> {
  const expiresAt = expiryFrom(now, days);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const url = await Promise.race([
      provider.shorten(uniqueLink(longUrl, now), expiresAt, controller.signal),
      new Promise<never>((_, reject) =>
        controller.signal.addEventListener('abort', () => reject(new Error('timeout')), { once: true }),
      ),
    ]);
    return { url, expiresAt };
  } finally {
    clearTimeout(timer);
  }
}
