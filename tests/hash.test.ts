import { describe, expect, it } from 'vitest';
import { normalizeLinkedIn, normalizeUrl, urlHash } from '@/lib/hash';

describe('normalizeUrl / urlHash (dedupe)', () => {
  it('collapses reddit hosts, slugs and subreddit casing to the post id', () => {
    const a = 'https://www.reddit.com/r/forhire/comments/1abcde/hiring_need_a_react_dev/';
    const b = 'https://old.reddit.com/r/ForHire/comments/1ABCDE/?utm_source=share';
    expect(normalizeUrl(a)).toBe('https://reddit.com/comments/1abcde');
    expect(urlHash(a)).toBe(urlHash(b));
  });
  it('drops tracking params, fragments, www and trailing slash; sorts params', () => {
    expect(normalizeUrl('http://www.Example.com/job/?b=2&utm_campaign=x&a=1#top')).toBe('https://example.com/job?a=1&b=2');
  });
  it('keeps meaningful query params (HN item ids differ)', () => {
    expect(urlHash('https://news.ycombinator.com/item?id=1')).not.toBe(urlHash('https://news.ycombinator.com/item?id=2'));
  });
  it('hash is stable and short', () => {
    expect(urlHash('https://example.com/a')).toMatch(/^[0-9a-f]{32}$/);
  });
  it('normalizes LinkedIn profile URLs', () => {
    expect(normalizeLinkedIn('https://pk.linkedin.com/in/Talha-Moosani/?originalSubdomain=pk')).toBe('https://www.linkedin.com/in/talha-moosani');
    expect(normalizeLinkedIn('linkedin.com/company/x')).toBeNull();
    expect(normalizeLinkedIn('')).toBeNull();
  });
});

import { actionSig } from '@/lib/auth';
describe('signed alert action links', () => {
  it('signature depends on lead, status and secret', async () => {
    const a = await actionSig(5, 'contacted', 'secret-one-1234567');
    expect(a).toMatch(/^[0-9a-f]{24}$/);
    expect(await actionSig(5, 'contacted', 'secret-one-1234567')).toBe(a);
    expect(await actionSig(6, 'contacted', 'secret-one-1234567')).not.toBe(a);
    expect(await actionSig(5, 'won', 'secret-one-1234567')).not.toBe(a);
    expect(await actionSig(5, 'contacted', 'secret-two-1234567')).not.toBe(a);
  });
});

import { linkedinSearchUrl, needsPerson, prospectLabel } from '@/lib/labels';
describe('company-only prospect labels', () => {
  it('flags missing person and builds a LinkedIn people search', () => {
    expect(needsPerson({ name: '  ' })).toBe(true);
    expect(prospectLabel({ name: '', company: 'Khan Realty' })).toBe('Khan Realty · person needed');
    expect(prospectLabel({ name: 'Ali', company: 'X' })).toBe('Ali');
    expect(linkedinSearchUrl({ title: 'Owner / CEO', company: 'Khan Realty' }))
      .toBe('https://www.linkedin.com/search/results/people/?keywords=Owner%20Khan%20Realty');
  });
});
