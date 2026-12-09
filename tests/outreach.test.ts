import { describe, expect, it } from 'vitest';
import { nameKey, parseConnectedOn, parseConnections, parseProspectsCsv } from '@/outreach/csv';
import { detectSegment } from '@/outreach/segment';
import { abVerdict, twoProportionTest } from '@/lib/stats';
import { fitNote, hasBanned, templateConnection, templateMessage, type DraftCtx } from '@/ai/drafts';

describe('parseProspectsCsv', () => {
  it('maps flexible headers, joins first/last name, normalizes LinkedIn, counts nameless rows', () => {
    const csv = '﻿First Name,Last Name,Job Title,Company Name,LinkedIn Profile,Industry,Location\n' +
      'Ayesha,Khan,Sales Director,Prime Realty,https://ae.linkedin.com/in/Ayesha-K/,Real Estate,Dubai\n' +
      ',,CEO,,,,\n';
    const { rows, skipped } = parseProspectsCsv(csv);
    expect(skipped).toBe(1);
    expect(rows).toEqual([{ name: 'Ayesha Khan', title: 'Sales Director', company: 'Prime Realty', linkedinUrl: 'https://www.linkedin.com/in/ayesha-k', industry: 'Real Estate', city: 'Dubai', notes: '' }]);
  });
  it('keeps company-only rows (person added later) and ignores extra columns', () => {
    const csv = 'name,title,company,linkedin_url,industry,city,notes,find_on_linkedin,website\n' +
      ',Owner,Khan Realty,,Real Estate,Karachi,Busy WhatsApp,https://www.linkedin.com/search/results/people/?keywords=x,https://khan.pk\n';
    const { rows, skipped } = parseProspectsCsv(csv);
    expect(skipped).toBe(0);
    expect(rows).toEqual([{ name: '', title: 'Owner', company: 'Khan Realty', linkedinUrl: null, industry: 'Real Estate', city: 'Karachi', notes: 'Busy WhatsApp' }]);
  });
  it('handles quoted commas', () => {
    const { rows } = parseProspectsCsv('name,company,notes\n"Omar S","City Motors, LLC","likes cars, bikes"');
    expect(rows[0].company).toBe('City Motors, LLC');
    expect(rows[0].notes).toBe('likes cars, bikes');
  });
});

describe('parseConnections (LinkedIn export)', () => {
  it('skips the Notes preamble and parses rows', () => {
    const csv = 'Notes:\n"When exporting your connection data, you may notice that some of the email addresses are missing."\n\n' +
      'First Name,Last Name,URL,Email Address,Company,Position,Connected On\n' +
      'Ayesha,Khan,https://www.linkedin.com/in/ayesha-k,,Prime Realty,Sales Director,06 Dec 2026\n';
    const [r] = parseConnections(csv);
    expect(r).toMatchObject({ name: 'Ayesha Khan', company: 'Prime Realty', title: 'Sales Director', linkedinUrl: 'https://www.linkedin.com/in/ayesha-k' });
    expect(r.connectedOn?.toISOString().slice(0, 10)).toBe('2026-12-06');
  });
  it('accepts pasted names and URLs', () => {
    const rows = parseConnections('Ayesha Khan, Prime Realty\nhttps://www.linkedin.com/in/omar-s\n\nBilal');
    expect(rows).toHaveLength(3);
    expect(rows[0]).toMatchObject({ name: 'Ayesha Khan', company: 'Prime Realty' });
    expect(rows[1]).toMatchObject({ name: '', linkedinUrl: 'https://www.linkedin.com/in/omar-s' });
  });
  it('parseConnectedOn handles bad input', () => {
    expect(parseConnectedOn('')).toBeNull();
    expect(parseConnectedOn('not a date')).toBeNull();
  });
  it('nameKey normalizes accents/case/spacing', () => {
    expect(nameKey('  José  Ali ')).toBe(nameKey('jose ali'));
  });
});

describe('detectSegment', () => {
  const segs = [
    { id: 1, key: 'real_estate', keywords: ['real estate', 'property', 'realty'] },
    { id: 2, key: 'car_dealership', keywords: ['motors', 'automotive', 'dealership'] },
    { id: 3, key: 'clinic', keywords: ['clinic', 'dental'] },
    { id: 9, key: 'other', keywords: [] },
  ];
  it('prefers industry matches', () => {
    expect(detectSegment({ industry: 'Real Estate', company: 'City Motors' }, segs)?.key).toBe('real_estate');
    expect(detectSegment({ title: 'GM', company: 'City Motors' }, segs)?.key).toBe('car_dealership');
  });
  it('word boundary: "property" does not match "propertyless"? still prefix-based, but not mid-word', () => {
    expect(detectSegment({ company: 'Smile Dental Care' }, segs)?.key).toBe('clinic');
    expect(detectSegment({ company: 'Accidental Media' }, segs)?.key).toBe('other');
  });
  it('falls back to other', () => {
    expect(detectSegment({ industry: 'Banking' }, segs)?.key).toBe('other');
  });
});

describe('A/B statistics', () => {
  it('z-test: clear difference is significant, equal rates are not', () => {
    expect(twoProportionTest(30, 100, 10, 100).p).toBeLessThan(0.01);
    expect(twoProportionTest(10, 100, 10, 100).p).toBeCloseTo(1, 5);
    expect(twoProportionTest(0, 0, 1, 1).p).toBe(1);
  });
  it('verdict requires samples and significance', () => {
    expect(abVerdict({ s: 5, n: 10 }, { s: 1, n: 10 }).winner).toBeNull();
    expect(abVerdict({ s: 30, n: 100 }, { s: 10, n: 100 }).winner).toBe('A');
    const close = abVerdict({ s: 12, n: 100 }, { s: 10, n: 100 });
    expect(close.winner).toBeNull();
    expect(close.leader).toBe('A');
  });
});

describe('draft guards', () => {
  const ctx: DraftCtx = {
    agency: 'GoSoft Labs', variant: 'A',
    prospect: { name: 'Ayesha Khan', title: 'Sales Director', company: 'Prime Realty', industry: 'Real Estate', city: 'Dubai', notes: '' },
    segment: { name: 'Real estate', offer: 'Free 7-day WhatsApp AI agent trial', angle: 'Speed-to-lead' },
  };
  it('fitNote enforces 300 chars at a sentence boundary', () => {
    const long = 'This is a sentence that is fairly long. '.repeat(12);
    const out = fitNote(long);
    expect(out.length).toBeLessThanOrEqual(300);
    expect(out.endsWith('.')).toBe(true);
  });
  it('detects banned clichés', () => {
    expect(hasBanned("Hi Sam, I'd love to connect!")).toBe(true);
    expect(hasBanned('I came across your profile and…')).toBe(true);
    expect(hasBanned('Noticed your work on lead quality in Dubai.')).toBe(false);
  });
  it('template notes are short, personal and cliché-free for both variants', () => {
    for (const variant of ['A', 'B'] as const) {
      const { note } = templateConnection({ ...ctx, variant });
      expect(note.length).toBeLessThanOrEqual(300);
      expect(note).toContain('Ayesha');
      expect(hasBanned(note)).toBe(false);
    }
  });
  it('template messages: welcome asks a question, day 7 carries the offer', () => {
    expect(templateMessage(ctx, 'welcome').trim().endsWith('?')).toBe(true);
    expect(templateMessage(ctx, 'followup_7')).toContain('Free 7-day WhatsApp AI agent trial');
  });
});
