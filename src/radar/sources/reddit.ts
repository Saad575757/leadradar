import { env } from '@/env';
import { stripHtml } from '@/lib/text';
import { parseFeed, type FeedItem } from '../rss-parse';
import { getText, type SourceAdapter } from './types';

let token: { value: string; exp: number } | null = null;

/** Official Reddit API, app-only OAuth (free "script" app). Used only when credentials are configured. */
async function oauthToken(ua: string): Promise<string | null> {
  const { REDDIT_CLIENT_ID: id, REDDIT_CLIENT_SECRET: secret } = env();
  if (!id || !secret) return null;
  if (token && token.exp > Date.now() + 60_000) return token.value;
  const r = await fetch('https://www.reddit.com/api/v1/access_token', {
    method: 'POST',
    headers: { Authorization: 'Basic ' + Buffer.from(`${id}:${secret}`).toString('base64'), 'User-Agent': ua, 'Content-Type': 'application/x-www-form-urlencoded' },
    body: 'grant_type=client_credentials',
    signal: AbortSignal.timeout(10000),
  });
  if (!r.ok) throw new Error(`Reddit OAuth HTTP ${r.status}`);
  const j = (await r.json()) as { access_token: string; expires_in: number };
  token = { value: j.access_token, exp: Date.now() + j.expires_in * 1000 };
  return token.value;
}

type Child = { data: { permalink: string; title: string; selftext?: string; selftext_html?: string; author: string; created_utc: number; url?: string } };

export function redditListingToItems(json: { data?: { children?: Child[] } }): FeedItem[] {
  return (json.data?.children ?? []).map(({ data: d }) => ({
    url: 'https://www.reddit.com' + d.permalink,
    title: d.title,
    body: d.selftext || stripHtml(d.selftext_html || ''),
    author: d.author ? 'u/' + d.author : null,
    postedAt: new Date(d.created_utc * 1000),
  }));
}

export const redditAdapter: SourceAdapter = {
  kind: 'reddit',
  describe: 'Subreddit name (e.g. forhire) and/or a search query (e.g. "need whatsapp bot")',
  validate: (c) => (c.subreddit || c.query ? (c.subreddit && !/^[A-Za-z0-9_]{2,21}$/.test(c.subreddit) ? 'Invalid subreddit name' : null) : 'Give a subreddit or a query'),
  async fetch(source, ctx) {
    const { subreddit, query } = source.config;
    const tok = await oauthToken(ctx.userAgent);
    if (tok) {
      const path = query
        ? `${subreddit ? `/r/${subreddit}` : ''}/search?q=${encodeURIComponent(query)}&sort=new&t=week&limit=50${subreddit ? '&restrict_sr=1' : ''}`
        : `/r/${subreddit}/new?limit=50`;
      const txt = await getText('https://oauth.reddit.com' + path, ctx.userAgent, { headers: { Authorization: 'Bearer ' + tok } });
      return redditListingToItems(JSON.parse(txt));
    }
    // No API credentials: Reddit's public RSS feeds (meant for feed readers).
    const url = query
      ? `https://www.reddit.com/${subreddit ? `r/${subreddit}/` : ''}search.rss?q=${encodeURIComponent(query)}&sort=new&t=week${subreddit ? '&restrict_sr=on' : ''}`
      : `https://www.reddit.com/r/${subreddit}/new/.rss?limit=50`;
    try {
      return parseFeed(await getText(url, ctx.userAgent));
    } catch (e) {
      const m = String((e as Error).message);
      if (/\b(403|404|429)\b/.test(m)) throw new Error(`${m}. Reddit limits anonymous feed access; add the free REDDIT_CLIENT_ID / REDDIT_CLIENT_SECRET (see README).`);
      throw e;
    }
  },
};
