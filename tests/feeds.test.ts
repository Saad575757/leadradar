import { describe, expect, it } from 'vitest';
import { parseFeed, unwrapLink } from '@/radar/rss-parse';
import { isAllowedByRobots } from '@/radar/robots';
import { hitsToItems } from '@/radar/sources/hn';
import { redditListingToItems } from '@/radar/sources/reddit';

const RSS = `<?xml version="1.0"?><rss version="2.0" xmlns:dc="http://purl.org/dc/elements/1.1/"><channel><title>Jobs</title>
<item><title>Need a &lt;b&gt;React&lt;/b&gt; dev</title><link>https://jobs.example.com/1</link><description><![CDATA[<p>Build a <b>dashboard</b></p><p>Budget $500</p>]]></description><pubDate>Mon, 07 Dec 2026 10:00:00 GMT</pubDate><dc:creator>alice</dc:creator></item>
<item><title>No link item</title></item></channel></rss>`;

const ATOM = `<?xml version="1.0" encoding="utf-8"?><feed xmlns="http://www.w3.org/2005/Atom"><title>Google Alert - need whatsapp bot</title>
<entry><id>tag:google.com,2013:googlealerts/feed:1</id><title type="html">Company &lt;b&gt;needs WhatsApp bot&lt;/b&gt;</title>
<link href="https://www.google.com/url?rct=j&amp;sa=t&amp;url=https://news.example.com/story%3Fid%3D5&amp;ct=ga"/>
<published>2026-12-07T09:00:00Z</published><content type="html">Looking for a &lt;b&gt;WhatsApp&lt;/b&gt; automation partner</content><author><name>bob</name></author></entry></feed>`;

describe('parseFeed', () => {
  it('parses RSS 2.0, strips HTML, skips items without links', () => {
    const items = parseFeed(RSS);
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ url: 'https://jobs.example.com/1', title: 'Need a React dev', author: 'alice' });
    expect(items[0].body).toBe('Build a dashboard\nBudget $500');
    expect(items[0].postedAt?.toISOString()).toBe('2026-12-07T10:00:00.000Z');
  });
  it('parses Atom (Google Alerts) and unwraps google redirect links', () => {
    const [i] = parseFeed(ATOM);
    expect(i.url).toBe('https://news.example.com/story?id=5');
    expect(i.title).toBe('Company needs WhatsApp bot');
    expect(i.body).toContain('WhatsApp automation partner');
    expect(i.author).toBe('bob');
  });
  it('rejects non-feeds', () => { expect(() => parseFeed('<html><body>hi</body></html>')).toThrow(); });
  it('unwrapLink leaves normal links alone', () => { expect(unwrapLink('https://a.com/x')).toBe('https://a.com/x'); });
});

describe('API mappers', () => {
  it('maps Reddit listings', () => {
    const [i] = redditListingToItems({ data: { children: [{ data: { permalink: '/r/forhire/comments/abc/x/', title: '[Hiring] app', selftext: 'body', author: 'u1', created_utc: 1_800_000_000 } }] } });
    expect(i).toMatchObject({ url: 'https://www.reddit.com/r/forhire/comments/abc/x/', title: '[Hiring] app', author: 'u/u1' });
  });
  it('maps HN comments, using first line as title', () => {
    const [i] = hitsToItems([{ objectID: '42', comment_text: 'SEEKING FREELANCER | Dubai<p>Need a Flutter app', author: 'pg', created_at_i: 1_800_000_000, story_title: 'Freelancer?' }]);
    expect(i.url).toBe('https://news.ycombinator.com/item?id=42');
    expect(i.title).toBe('SEEKING FREELANCER | Dubai');
    expect(i.body).toContain('Need a Flutter app');
  });
});

describe('robots.txt', () => {
  const txt = 'User-agent: *\nDisallow: /private\nAllow: /private/feed\n\nUser-agent: badbot\nDisallow: /';
  it('applies longest match', () => {
    expect(isAllowedByRobots(txt, '/jobs.rss')).toBe(true);
    expect(isAllowedByRobots(txt, '/private/x')).toBe(false);
    expect(isAllowedByRobots(txt, '/private/feed.xml')).toBe(true);
  });
  it('uses the specific agent group', () => { expect(isAllowedByRobots(txt, '/jobs', 'BadBot/1.0')).toBe(false); });
  it('empty robots allows all', () => { expect(isAllowedByRobots('', '/x')).toBe(true); });
});
