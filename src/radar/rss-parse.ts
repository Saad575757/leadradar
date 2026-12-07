import { XMLParser } from 'fast-xml-parser';
import { stripHtml } from '@/lib/text';

export type FeedItem = { url: string; title: string; body: string; author: string | null; postedAt: Date | null };

const parser = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: '@_', textNodeName: '#text', processEntities: true, htmlEntities: true });

const arr = <T,>(x: T | T[] | undefined | null): T[] => (x == null ? [] : Array.isArray(x) ? x : [x]);
const txt = (x: unknown): string => {
  if (x == null) return '';
  if (typeof x === 'string' || typeof x === 'number') return String(x);
  if (typeof x === 'object') { const o = x as Record<string, unknown>; return txt(o['#text'] ?? o['name'] ?? ''); }
  return '';
};

/** Google Alerts wraps links: https://www.google.com/url?...&url=<real>. Unwrap them. */
export function unwrapLink(href: string): string {
  try {
    const u = new URL(href);
    if (/(^|\.)google\.[a-z.]+$/.test(u.hostname) && u.pathname === '/url') return u.searchParams.get('url') || u.searchParams.get('q') || href;
  } catch { /* not a URL */ }
  return href;
}

function atomLink(link: unknown): string {
  const links = arr(link as Record<string, string> | Record<string, string>[]);
  const alt = links.find((l) => typeof l === 'object' && (!l['@_rel'] || l['@_rel'] === 'alternate')) ?? links[0];
  if (!alt) return '';
  return typeof alt === 'string' ? alt : alt['@_href'] || '';
}

const date = (s: string) => { const t = Date.parse(s); return Number.isFinite(t) ? new Date(t) : null; };

/** Parses RSS 2.0 and Atom (Reddit, Google Alerts, most job boards). */
export function parseFeed(xml: string): FeedItem[] {
  const doc = parser.parse(xml);
  if (doc?.rss?.channel) {
    return arr(doc.rss.channel.item).map((it: Record<string, unknown>) => ({
      url: unwrapLink(txt(it.link) || txt(it.guid)).trim(),
      title: stripHtml(txt(it.title)),
      body: stripHtml(txt(it['content:encoded']) || txt(it.description)),
      author: txt(it['dc:creator']) || txt(it.author) || null,
      postedAt: date(txt(it.pubDate) || txt(it['dc:date'])),
    })).filter((i) => i.url && i.title);
  }
  if (doc?.feed) {
    return arr(doc.feed.entry).map((e: Record<string, unknown>) => ({
      url: unwrapLink(atomLink(e.link)).trim(),
      title: stripHtml(txt(e.title)),
      body: stripHtml(txt(e.content) || txt(e.summary)),
      author: txt((e.author as Record<string, unknown>)?.name ?? e.author) || null,
      postedAt: date(txt(e.published) || txt(e.updated)),
    })).filter((i) => i.url && i.title);
  }
  if (doc?.['rdf:RDF']) {
    return arr(doc['rdf:RDF'].item).map((it: Record<string, unknown>) => ({
      url: txt(it.link), title: stripHtml(txt(it.title)), body: stripHtml(txt(it.description)), author: txt(it['dc:creator']) || null, postedAt: date(txt(it['dc:date'])),
    })).filter((i) => i.url && i.title);
  }
  throw new Error('Not an RSS/Atom feed');
}
