import type { Source } from '@/db/schema';
import type { FeedItem } from '../rss-parse';

export type FetchContext = { since: Date; userAgent: string };
export type SourceAdapter = {
  kind: Source['kind'];
  /** Human hint for the dashboard "add source" form. */
  describe: string;
  validate(config: Source['config']): string | null;
  fetch(source: Source, ctx: FetchContext): Promise<FeedItem[]>;
};
export type { FeedItem };

export async function getText(url: string, ua: string, init: RequestInit = {}): Promise<string> {
  const r = await fetch(url, { ...init, headers: { 'User-Agent': ua, Accept: 'application/rss+xml, application/atom+xml, application/xml, application/json, text/xml, */*', ...(init.headers || {}) }, signal: AbortSignal.timeout(15000), cache: 'no-store' });
  if (r.status === 429) throw new Error(`429 rate limited by ${new URL(url).hostname}`);
  if (!r.ok) throw new Error(`HTTP ${r.status} from ${new URL(url).hostname}`);
  return r.text();
}
