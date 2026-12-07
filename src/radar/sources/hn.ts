import { stripHtml } from '@/lib/text';
import type { FeedItem } from '../rss-parse';
import { getText, type SourceAdapter } from './types';

const API = 'https://hn.algolia.com/api/v1';
type Hit = { objectID: string; title?: string | null; story_title?: string | null; story_text?: string | null; comment_text?: string | null; author: string; created_at_i: number; url?: string | null };

export function hitsToItems(hits: Hit[]): FeedItem[] {
  return hits.map((h) => {
    const body = stripHtml(h.comment_text || h.story_text || '');
    const title = h.title || (body.split('\n')[0] || '').slice(0, 140) || `Comment on: ${h.story_title ?? 'HN'}`;
    return { url: `https://news.ycombinator.com/item?id=${h.objectID}`, title, body, author: h.author, postedAt: new Date(h.created_at_i * 1000) };
  });
}

async function latestFreelancerThread(ua: string): Promise<string | null> {
  const j = JSON.parse(await getText(`${API}/search_by_date?tags=story,author_whoishiring&query=freelancer&hitsPerPage=5`, ua)) as { hits: Hit[] };
  return j.hits.find((h) => /freelancer/i.test(h.title || ''))?.objectID ?? null;
}

/** Hacker News via the free Algolia API: keyword search, or the monthly "Freelancer? Seeking freelancer?" thread. */
export const hnAdapter: SourceAdapter = {
  kind: 'hn',
  describe: 'Keyword query, or the monthly "Seeking freelancer" thread',
  validate: (c) => (c.query || c.thread === 'freelancer' ? null : 'Give a query or choose the freelancer thread'),
  async fetch(source, ctx) {
    const since = Math.floor(ctx.since.getTime() / 1000);
    let url: string;
    if (source.config.thread === 'freelancer') {
      const id = await latestFreelancerThread(ctx.userAgent);
      if (!id) return [];
      url = `${API}/search_by_date?tags=comment,story_${id}&hitsPerPage=100&numericFilters=created_at_i>${since}`;
    } else {
      url = `${API}/search_by_date?query=${encodeURIComponent(source.config.query!)}&tags=${encodeURIComponent(source.config.tags || '(story,comment)')}&hitsPerPage=50&numericFilters=created_at_i>${since}`;
    }
    const j = JSON.parse(await getText(url, ctx.userAgent)) as { hits: Hit[] };
    // Keyword searches also match the monthly hiring threads: "Who wants to be hired?" is job seekers and
    // "Who is hiring?" is full-time employers. Neither is a project buyer (the freelancer thread has its own source).
    const hits = source.config.thread ? j.hits : j.hits.filter((h) => !/who wants to be hired|who is hiring/i.test(h.story_title ?? ''));
    return hitsToItems(hits);
  },
};
