export type SegmentLite = { id: number; key: string; keywords: string[] };

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Best-matching segment by keyword hits in industry/title/company/notes (industry counts double). */
export function detectSegment(p: { industry?: string; title?: string; company?: string; notes?: string }, segments: SegmentLite[]): SegmentLite | null {
  const ind = (p.industry ?? '').toLowerCase();
  const rest = `${p.title ?? ''} ${p.company ?? ''} ${p.notes ?? ''}`.toLowerCase();
  let best: SegmentLite | null = null, bestScore = 0;
  for (const s of segments) {
    let score = 0;
    for (const k of s.keywords) {
      const re = new RegExp(`\\b${escapeRe(k.toLowerCase())}`, 'i');
      if (re.test(ind)) score += 2;
      if (re.test(rest)) score += 1;
    }
    if (score > bestScore) { best = s; bestScore = score; }
  }
  return best ?? segments.find((s) => s.key === 'other') ?? null;
}
