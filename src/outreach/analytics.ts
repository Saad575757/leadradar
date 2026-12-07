import { sql } from 'drizzle-orm';
import { db, schema } from '@/db';
import { abVerdict, rate } from '@/lib/stats';

export type Funnel = { total: number; requested: number; connected: number; messaged: number; replied: number; meetings: number; won: number; lost: number };
const empty = (): Funnel => ({ total: 0, requested: 0, connected: 0, messaged: 0, replied: 0, meetings: 0, won: 0, lost: 0 });

export const acceptance = (f: Funnel) => rate(f.connected, f.requested);
export const replyRate = (f: Funnel) => rate(f.replied, f.messaged);

export async function outreachAnalytics() {
  const P = schema.prospects;
  const rows = await db().select({
    segmentId: P.segmentId, variant: P.variant,
    total: sql<number>`count(*)::int`,
    requested: sql<number>`count(${P.requestSentAt})::int`,
    connected: sql<number>`count(*) filter (where ${P.connectedAt} is not null and ${P.requestSentAt} is not null)::int`,
    connectedAll: sql<number>`count(${P.connectedAt})::int`,
    messaged: sql<number>`count(${P.messagedAt})::int`,
    replied: sql<number>`count(*) filter (where ${P.repliedAt} is not null and ${P.messagedAt} is not null)::int`,
    meetings: sql<number>`count(${P.meetingAt})::int`,
    won: sql<number>`count(*) filter (where ${P.stage} = 'won')::int`,
    lost: sql<number>`count(*) filter (where ${P.stage} = 'lost')::int`,
  }).from(P).groupBy(P.segmentId, P.variant);
  const segs = await db().select().from(schema.segments);
  const segName = (id: number | null) => segs.find((s) => s.id === id)?.name ?? 'Unassigned';

  const add = (a: Funnel, r: (typeof rows)[number]) => {
    a.total += r.total; a.requested += r.requested; a.connected += r.connected; a.messaged += r.messaged;
    a.replied += r.replied; a.meetings += r.meetings; a.won += r.won; a.lost += r.lost;
  };
  const overall = empty();
  const byVariant = { A: empty(), B: empty() };
  const bySegment = new Map<string, { all: Funnel; A: Funnel; B: Funnel }>();
  for (const r of rows) {
    add(overall, r); add(byVariant[r.variant], r);
    const k = segName(r.segmentId);
    if (!bySegment.has(k)) bySegment.set(k, { all: empty(), A: empty(), B: empty() });
    const s = bySegment.get(k)!; add(s.all, r); add(s[r.variant], r);
  }
  const ab = {
    acceptance: abVerdict({ s: byVariant.A.connected, n: byVariant.A.requested }, { s: byVariant.B.connected, n: byVariant.B.requested }),
    reply: abVerdict({ s: byVariant.A.replied, n: byVariant.A.messaged }, { s: byVariant.B.replied, n: byVariant.B.messaged }),
  };
  return { overall, byVariant, bySegment: [...bySegment.entries()].sort((a, b) => b[1].all.total - a[1].all.total), ab };
}
