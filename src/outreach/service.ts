import { and, asc, eq, gte, inArray, isNull, lt, ne, notInArray, sql } from 'drizzle-orm';
import { db, schema } from '@/db';
import type { Prospect, Stage, TaskKind, Variant } from '@/db/schema';
import type { DraftCtx } from '@/ai/drafts';
import { getSettings, HARD_MAX_CONNECTS } from '@/lib/settings';
import { addDays, pktDate, startOfPktDay } from '@/lib/time';
import { abVerdict } from '@/lib/stats';
import { nameKey, parseConnections, parseProspectsCsv } from './csv';
import { normalizeLinkedIn } from '@/lib/hash';
import { detectSegment } from './segment';

const P = schema.prospects;
const T = schema.outreachTasks;

// ---------- context for AI drafts ----------
export async function draftContext(p: Prospect): Promise<DraftCtx> {
  const s = await getSettings();
  const segment = p.segmentId ? await db().query.segments.findFirst({ where: eq(schema.segments.id, p.segmentId) }) : null;
  return {
    agency: s.agencyProfile,
    prospect: { name: p.name, title: p.title, company: p.company, industry: p.industry, city: p.city, notes: p.notes },
    segment: segment ? { name: segment.name, offer: segment.offer, angle: segment.angle } : null,
    variant: p.variant,
  };
}

// ---------- A/B assignment ----------
/** Balanced 50/50 until a variant wins on reply rate (p<0.05, n>=20 each); then 80% winner / 20% explore. */
export async function pickVariantFn(): Promise<() => Variant> {
  const rows = await db().select({
    variant: P.variant,
    n: sql<number>`count(*)::int`,
    messaged: sql<number>`count(${P.messagedAt})::int`,
    replied: sql<number>`count(${P.repliedAt})::int`,
  }).from(P).groupBy(P.variant);
  const get = (v: Variant) => rows.find((r) => r.variant === v) ?? { n: 0, messaged: 0, replied: 0 };
  const a = get('A'), b = get('B');
  const verdict = abVerdict({ s: a.replied, n: a.messaged }, { s: b.replied, n: b.messaged });
  let countA = a.n, countB = b.n;
  return () => {
    let v: Variant;
    if (verdict.winner) v = Math.random() < 0.8 ? verdict.winner : verdict.winner === 'A' ? 'B' : 'A';
    else v = countA <= countB ? 'A' : 'B';
    if (v === 'A') countA++; else countB++;
    return v;
  };
}

// ---------- import ----------
export async function importProspects(csv: string) {
  const { rows, skipped } = parseProspectsCsv(csv);
  const segs = await db().select().from(schema.segments);
  const variant = await pickVariantFn();
  // Company-only targets waiting for a person, keyed by lower-case company name
  const open = new Map((await db().select({ id: P.id, company: P.company }).from(P).where(and(eq(P.name, ''), eq(P.stage, 'not_contacted'))))
    .map((p) => [p.company.trim().toLowerCase(), p.id]));
  let inserted = 0, duplicates = 0, companiesOnly = 0, filled = 0;
  for (const r of rows) {
    const key = r.company.trim().toLowerCase();
    const placeholder = key ? open.get(key) : undefined;
    if (!r.name) {
      if (placeholder) { duplicates++; continue; }
    } else if (placeholder) {
      // Same list uploaded again with the person filled in: complete the waiting company row.
      try {
        await db().update(P).set({ name: r.name, title: r.title || undefined, linkedinUrl: r.linkedinUrl, updatedAt: new Date() }).where(eq(P.id, placeholder));
        open.delete(key); filled++; continue;
      } catch { duplicates++; continue; } // profile already exists on another prospect
    }
    const seg = detectSegment(r, segs);
    const res = await db().insert(P).values({ ...r, segmentId: seg?.id ?? null, variant: variant(), source: 'csv' })
      .onConflictDoNothing({ target: P.linkedinUrl }).returning({ id: P.id });
    if (!res.length) { duplicates++; continue; }
    inserted++;
    if (!r.name) { companiesOnly++; if (key) open.set(key, res[0].id); }
  }
  return { parsed: rows.length, inserted, duplicates, skipped, companiesOnly, filled };
}

/** Adds the person to a company-only prospect. */
export async function setPerson(id: number, name: string, url: string) {
  const linkedinUrl = normalizeLinkedIn(url);
  if (!name.trim()) return { ok: false as const, error: "Enter the person's name" };
  if (url.trim() && !linkedinUrl) return { ok: false as const, error: 'That is not a linkedin.com/in/… profile link' };
  if (linkedinUrl) {
    const [dupe] = await db().select({ id: P.id, name: P.name }).from(P).where(and(eq(P.linkedinUrl, linkedinUrl), ne(P.id, id))).limit(1);
    if (dupe) return { ok: false as const, error: `This profile is already in your list (${dupe.name || 'another prospect'})` };
  }
  await db().update(P).set({ name: name.trim(), linkedinUrl, connectionNote: null, updatedAt: new Date() }).where(eq(P.id, id));
  return { ok: true as const };
}

// ---------- daily queue ----------
export async function todayQueue() {
  const s = await getSettings();
  const cap = Math.min(s.dailyConnectCap, HARD_MAX_CONNECTS);
  const today = pktDate();
  const dayStart = startOfPktDay();
  // unsent items from earlier days roll over to today
  await db().update(P).set({ queuedOn: today }).where(and(eq(P.stage, 'not_contacted'), lt(P.queuedOn, today)));
  const [{ sent }] = await db().select({ sent: sql<number>`count(*)::int` }).from(P).where(gte(P.requestSentAt, dayStart));
  const [{ queued }] = await db().select({ queued: sql<number>`count(*)::int` }).from(P).where(and(eq(P.queuedOn, today), eq(P.stage, 'not_contacted')));
  const room = cap - sent - queued;
  if (room > 0) {
    const ids = (await db().select({ id: P.id }).from(P).where(and(eq(P.stage, 'not_contacted'), isNull(P.queuedOn))).orderBy(asc(P.createdAt), asc(P.id)).limit(room)).map((r) => r.id);
    if (ids.length) await db().update(P).set({ queuedOn: today }).where(inArray(P.id, ids));
  }
  const items = await db().select().from(P).where(and(eq(P.queuedOn, today), eq(P.stage, 'not_contacted'))).orderBy(asc(P.id));
  const doneToday = await db().select().from(P).where(gte(P.requestSentAt, dayStart)).orderBy(asc(P.requestSentAt));
  const [{ backlog }] = await db().select({ backlog: sql<number>`count(*)::int` }).from(P).where(and(eq(P.stage, 'not_contacted'), isNull(P.queuedOn)));
  return { cap, sent, items, doneToday, backlog, hardMax: HARD_MAX_CONNECTS };
}

// ---------- stages & sequence ----------
const STAMP: Partial<Record<Stage, keyof Prospect>> = {
  request_sent: 'requestSentAt', connected: 'connectedAt', messaged: 'messagedAt', replied: 'repliedAt', meeting: 'meetingAt', won: 'closedAt', lost: 'closedAt',
};
const ORDER: Stage[] = ['not_contacted', 'request_sent', 'connected', 'messaged', 'replied', 'meeting', 'won'];
const STOPS: Stage[] = ['replied', 'meeting', 'won', 'lost'];

/**
 * Moves a prospect to a stage, stamping that stage and back-filling earlier funnel stamps
 * (a reply implies a connection), so analytics funnels stay consistent.
 */
export async function setStage(id: number, stage: Stage, at: Date = new Date()) {
  const p = await db().query.prospects.findFirst({ where: eq(P.id, id) });
  if (!p) return null;
  const patch: Record<string, unknown> = { stage, updatedAt: new Date() };
  const idx = ORDER.indexOf(stage === 'lost' ? 'not_contacted' : stage);
  for (const s of ORDER.slice(1, idx + 1)) { const k = STAMP[s]!; if (!p[k]) patch[k] = at; }
  if (stage === 'lost' && !p.closedAt) patch.closedAt = at;
  if (stage === 'not_contacted') Object.assign(patch, { requestSentAt: null, connectedAt: null, messagedAt: null, repliedAt: null, meetingAt: null, closedAt: null });
  await db().update(P).set(patch).where(eq(P.id, id));
  if (STOPS.includes(stage)) await db().update(T).set({ status: 'cancelled' }).where(and(eq(T.prospectId, id), eq(T.status, 'pending')));
  if (stage === 'connected') await ensureTask(id, 'welcome', p.variant, new Date());
  return stage;
}

export async function markRequestSent(id: number) {
  const [me] = await db().select({ name: P.name }).from(P).where(eq(P.id, id)).limit(1);
  if (me && !me.name.trim()) return { ok: false, error: 'Add the person first (name + LinkedIn profile)' };
  const [{ sent }] = await db().select({ sent: sql<number>`count(*)::int` }).from(P).where(gte(P.requestSentAt, startOfPktDay()));
  if (sent >= HARD_MAX_CONNECTS) return { ok: false, error: `Hard daily limit reached (${HARD_MAX_CONNECTS}). Protect the account: continue tomorrow.` };
  await setStage(id, 'request_sent');
  return { ok: true };
}

export async function ensureTask(prospectId: number, kind: TaskKind, variant: Variant, dueAt: Date) {
  await db().insert(T).values({ prospectId, kind, variant, dueAt }).onConflictDoNothing({ target: [T.prospectId, T.kind] });
}

export async function markTaskSent(taskId: number, body?: string) {
  const task = await db().query.outreachTasks.findFirst({ where: eq(T.id, taskId) });
  if (!task || task.status !== 'pending') return;
  const now = new Date();
  await db().update(T).set({ status: 'sent', sentAt: now, ...(body ? { body } : {}) }).where(eq(T.id, taskId));
  const p = await db().query.prospects.findFirst({ where: eq(P.id, task.prospectId) });
  if (!p || STOPS.includes(p.stage)) return;
  if (ORDER.indexOf(p.stage) < ORDER.indexOf('messaged')) await setStage(p.id, 'messaged', now);
  if (task.kind === 'welcome') await ensureTask(p.id, 'followup_3', p.variant, addDays(now, 3));
  if (task.kind === 'followup_3') {
    const welcome = await db().query.outreachTasks.findFirst({ where: and(eq(T.prospectId, p.id), eq(T.kind, 'welcome')) });
    const due = addDays(welcome?.sentAt ?? now, 7);
    await ensureTask(p.id, 'followup_7', p.variant, due > now ? due : addDays(now, 1));
  }
}

export const skipTask = (taskId: number) => db().update(T).set({ status: 'cancelled' }).where(eq(T.id, taskId));

// ---------- connections export ----------
export async function importConnections(text: string, sinceDays = 14) {
  const rows = parseConnections(text);
  const all = await db().select({ id: P.id, name: P.name, company: P.company, linkedinUrl: P.linkedinUrl, stage: P.stage }).from(P);
  const byUrl = new Map(all.filter((p) => p.linkedinUrl).map((p) => [p.linkedinUrl!, p]));
  const byName = new Map<string, typeof all>();
  for (const p of all) { const k = nameKey(p.name); byName.set(k, [...(byName.get(k) ?? []), p]); }
  const segs = await db().select().from(schema.segments);
  const variant = await pickVariantFn();
  const cutoff = Date.now() - sinceDays * 86400_000;
  const stats = { total: rows.length, newlyConnected: 0, newProspects: 0, alreadyKnown: 0, olderSkipped: 0 };
  for (const r of rows) {
    let match = r.linkedinUrl ? byUrl.get(r.linkedinUrl) : undefined;
    if (!match && r.name) {
      const cands = byName.get(nameKey(r.name)) ?? [];
      match = cands.length === 1 ? cands[0] : cands.find((c) => r.company && c.company.toLowerCase() === r.company.toLowerCase());
    }
    if (match) {
      if (match.stage === 'not_contacted' || match.stage === 'request_sent') { await setStage(match.id, 'connected', r.connectedOn ?? new Date()); stats.newlyConnected++; }
      else stats.alreadyKnown++;
      continue;
    }
    if (r.connectedOn && r.connectedOn.getTime() < cutoff) { stats.olderSkipped++; continue; }
    if (!r.name) continue;
    const seg = detectSegment({ title: r.title, company: r.company }, segs);
    const [p] = await db().insert(P).values({
      name: r.name, title: r.title, company: r.company, linkedinUrl: r.linkedinUrl, segmentId: seg?.id ?? null,
      variant: variant(), source: 'connections', stage: 'connected', connectedAt: r.connectedOn ?? new Date(),
    }).onConflictDoNothing({ target: P.linkedinUrl }).returning({ id: P.id, variant: P.variant });
    // not stamped request_sent: we don't know who sent the request, so it stays out of acceptance-rate stats
    if (p) { await ensureTask(p.id, 'welcome', p.variant, new Date()); stats.newProspects++; }
    else stats.alreadyKnown++;
  }
  return stats;
}

// ---------- tasks ----------
export async function dueTasks(horizonDays = 0) {
  const until = addDays(new Date(), horizonDays);
  return db().select({ task: T, prospect: P }).from(T).innerJoin(P, eq(T.prospectId, P.id))
    .where(and(eq(T.status, 'pending'), sql`${T.dueAt} <= ${until}`, notInArray(P.stage, STOPS))).orderBy(asc(T.dueAt));
}

export async function upcomingTasks() {
  return db().select({ task: T, prospect: P }).from(T).innerJoin(P, eq(T.prospectId, P.id))
    .where(and(eq(T.status, 'pending'), sql`${T.dueAt} > now()`, ne(P.stage, 'lost'))).orderBy(asc(T.dueAt)).limit(30);
}
