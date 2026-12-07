import { parseFeed } from '../rss-parse';
import { robotsAllows } from '../robots';
import { getText, type SourceAdapter } from './types';

/** Any RSS / Atom feed URL: Google Alerts, job boards, blogs, Reddit search feeds… */
export const rssAdapter: SourceAdapter = {
  kind: 'rss',
  describe: 'Feed URL (RSS or Atom), e.g. a Google Alerts feed',
  validate: (c) => {
    try { const u = new URL(c.url || ''); return /^https?:$/.test(u.protocol) ? null : 'URL must be http(s)'; } catch { return 'Enter a valid feed URL'; }
  },
  async fetch(source, ctx) {
    const url = source.config.url!;
    // Google Alerts feeds are personal subscription feeds meant for feed readers; everything else honours robots.txt.
    const isAlertsFeed = /google\.[a-z.]+\/alerts\/feeds\//.test(url);
    if (!isAlertsFeed && !(await robotsAllows(url, ctx.userAgent))) throw new Error('Blocked by robots.txt');
    return parseFeed(await getText(url, ctx.userAgent));
  },
};
