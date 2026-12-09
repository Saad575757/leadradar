import Papa from 'papaparse';
import { normalizeLinkedIn } from '@/lib/hash';

export type ProspectRow = { name: string; title: string; company: string; linkedinUrl: string | null; industry: string; city: string; notes: string };
export type ConnectionRow = { name: string; company: string; title: string; linkedinUrl: string | null; connectedOn: Date | null };

const norm = (h: string) => h.toLowerCase().replace(/[^a-z]/g, '');
const pick = (row: Record<string, string>, ...keys: string[]) => {
  for (const k of keys) { const v = row[k]; if (v != null && String(v).trim()) return String(v).trim(); }
  return '';
};

/**
 * Prospect CSV with flexible headers (name | first+last, title/position/headline, company, linkedin url, industry, city/location, notes).
 * A row with a company but no name is kept as a company-only target (name = ''): the person is added later in the queue.
 */
export function parseProspectsCsv(text: string): { rows: ProspectRow[]; skipped: number } {
  const res = Papa.parse<Record<string, string>>(text.replace(/^﻿/, '').trim(), { header: true, skipEmptyLines: true, transformHeader: norm });
  let skipped = 0;
  const rows: ProspectRow[] = [];
  for (const r of res.data) {
    const name = pick(r, 'name', 'fullname', 'contactname') || [pick(r, 'firstname'), pick(r, 'lastname')].filter(Boolean).join(' ');
    const company = pick(r, 'company', 'companyname', 'organization', 'organisation', 'business');
    if (!name && !company) { skipped++; continue; }
    rows.push({
      name,
      title: pick(r, 'title', 'jobtitle', 'position', 'headline', 'role', 'designation'),
      company: pick(r, 'company', 'companyname', 'organization', 'organisation', 'business'),
      linkedinUrl: normalizeLinkedIn(pick(r, 'linkedinurl', 'linkedin', 'linkedinprofile', 'profileurl', 'url', 'profile')),
      industry: pick(r, 'industry', 'segment', 'sector', 'category'),
      city: pick(r, 'city', 'location', 'region', 'country'),
      notes: pick(r, 'notes', 'note', 'comments'),
    });
  }
  return { rows, skipped };
}

/** Parses "Connected On" values like "06 Dec 2026" or ISO dates. */
export function parseConnectedOn(s: string): Date | null {
  if (!s) return null;
  const t = Date.parse(s.trim() + (/^\d{1,2} [A-Za-z]{3} \d{4}$/.test(s.trim()) ? ' 12:00 UTC' : ''));
  return Number.isFinite(t) ? new Date(t) : null;
}

/**
 * LinkedIn "Connections.csv" export (Settings → Data privacy → Get a copy of your data).
 * It starts with a few "Notes:" lines before the real header row; we skip to "First Name,…".
 * Also accepts pasted plain names, one per line ("Name" or "Name, Company").
 */
export function parseConnections(text: string): ConnectionRow[] {
  const clean = text.replace(/^﻿/, '');
  const lines = clean.split(/\r?\n/);
  const headerIdx = lines.findIndex((l) => /^"?first name"?\s*,/i.test(l.trim()));
  if (headerIdx >= 0) {
    const res = Papa.parse<Record<string, string>>(lines.slice(headerIdx).join('\n'), { header: true, skipEmptyLines: true, transformHeader: norm });
    return res.data.map((r) => ({
      name: [pick(r, 'firstname'), pick(r, 'lastname')].filter(Boolean).join(' '),
      company: pick(r, 'company'),
      title: pick(r, 'position'),
      linkedinUrl: normalizeLinkedIn(pick(r, 'url')),
      connectedOn: parseConnectedOn(pick(r, 'connectedon')),
    })).filter((r) => r.name);
  }
  return lines.map((l) => l.trim()).filter((l) => l && !/^notes?:/i.test(l)).map((l) => {
    const [name, company = ''] = l.split(/\s*[,|\t]\s*/);
    const url = normalizeLinkedIn(l);
    return { name: url ? '' : name, company: url ? '' : company, title: '', linkedinUrl: url, connectedOn: null };
  }).filter((r) => r.name || r.linkedinUrl);
}

export const firstName = (name: string) => name.trim().split(/\s+/)[0] ?? name;
export const nameKey = (name: string) => name.toLowerCase().normalize('NFKD').replace(/[^a-z ]/g, '').replace(/\s+/g, ' ').trim();
