import { createHash } from 'crypto';

const TRACKING = /^(utm_[a-z]+|ref|ref_src|ref_url|fbclid|gclid|mc_cid|mc_eid|share_id|context|rdt|sh|si|feature|source)$/i;

/** Canonical form of a URL so the same post reached via different feeds dedupes to one row. */
export function normalizeUrl(raw: string): string {
  let u: URL;
  try { u = new URL(raw.trim()); } catch { return raw.trim().toLowerCase(); }
  u.protocol = 'https:';
  let host = u.hostname.toLowerCase().replace(/^(www|old|new|m|np)\./, '');
  if (host === 'redd.it') host = 'reddit.com';
  u.hostname = host;
  u.hash = '';
  u.port = '';
  // reddit: /r/sub/comments/<id>/<slug>/ -> keep only the id (slug and subreddit casing vary)
  const rm = host === 'reddit.com' && u.pathname.match(/\/comments\/([a-z0-9]+)/i);
  if (rm) return `https://reddit.com/comments/${rm[1].toLowerCase()}`;
  const keep = [...u.searchParams.entries()].filter(([k]) => !TRACKING.test(k)).sort(([a], [b]) => a.localeCompare(b));
  u.search = keep.length ? '?' + new URLSearchParams(keep).toString() : '';
  if (u.pathname.length > 1) u.pathname = u.pathname.replace(/\/+$/, '');
  const out = u.toString();
  return u.pathname === '/' && !u.search ? out.replace(/\/$/, '') : out;
}

export const urlHash = (url: string) => createHash('sha256').update(normalizeUrl(url)).digest('hex').slice(0, 32);

/** linkedin.com/in/<slug> in one canonical shape (or null if it isn't a profile URL). */
export function normalizeLinkedIn(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const m = String(raw).trim().match(/linkedin\.com\/(in|pub)\/([^/?#\s]+)/i);
  if (!m) return null;
  return `https://www.linkedin.com/in/${decodeURIComponent(m[2]).toLowerCase()}`;
}
