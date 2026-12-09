import { and, desc, eq, gte, lt, lte, sql } from 'drizzle-orm';
import { db, schema } from '@/db';
import { hasEmail, hasNtfy } from '@/env';
import { getSettings } from '@/lib/settings';
import { escapeHtml as e, truncate } from '@/lib/text';
import { addDays, pktDate } from '@/lib/time';
import { sendEmail } from '@/notify/email';
import { appUrl } from '@/notify/format';
import { publishNtfy } from '@/notify/ntfy';
import { prepareQueue } from '@/outreach/prepare';

export type QueuePrep = Awaited<ReturnType<typeof prepareQueue>>;

export type Digest = { subject: string; html: string; text: string; short: string };

export async function buildDigest(prep?: QueuePrep): Promise<Digest> {
  const s = await getSettings();
  const since = new Date(Date.now() - 24 * 3600_000);
  const L = schema.leads;
  const [counts] = await db().select({
    fetched: sql<number>`count(*)::int`,
    passed: sql<number>`count(*) filter (where ${L.aiState} <> 'filtered')::int`,
    leads: sql<number>`count(*) filter (where ${L.isLead})::int`,
    hot: sql<number>`count(*) filter (where ${L.isLead} and ${L.score} >= ${s.scoreThreshold})::int`,
  }).from(L).where(gte(L.createdAt, since));
  const top = await db().select().from(L).where(and(gte(L.createdAt, since), eq(L.isLead, true))).orderBy(desc(L.score)).limit(8);
  const followUps = await db().select().from(L).where(and(lte(L.followUpAt, addDays(new Date(), 1)), eq(L.status, 'contacted'))).limit(10);
  const [out] = await db().select({
    queue: sql<number>`count(*) filter (where ${schema.prospects.stage} = 'not_contacted')::int`,
    sentYesterday: sql<number>`count(*) filter (where ${schema.prospects.requestSentAt} >= ${since})::int`,
  }).from(schema.prospects);
  const [tasks] = await db().select({ due: sql<number>`count(*)::int` }).from(schema.outreachTasks)
    .where(and(eq(schema.outreachTasks.status, 'pending'), lte(schema.outreachTasks.dueAt, addDays(new Date(), 1))));

  const app = appUrl();
  const link = (href: string, label: string) => `<a href="${e(href)}" style="color:#16a34a">${e(label)}</a>`;
  const stats = `${counts.fetched} posts scanned · ${counts.passed} passed keywords · ${counts.leads} leads · ${counts.hot} hot`;
  const ready = prep ? Math.max(0, Math.min(prep.ready, prep.cap - prep.sentToday)) : 0;
  const need = prep?.needPerson ?? 0;
  const morning = [
    prep && ready > 0 ? `Today's ${ready} prospects are ready, notes already written. Open Focus mode and press O → paste → Send → S for each one (about ${Math.max(1, Math.round(ready * 15 / 60))} min).` : '',
    need > 0 ? `${need} companies in today's queue still need a person: press F in Focus mode to search LinkedIn, then paste the name and profile link.` : '',
  ].filter(Boolean).join(' ');
  const linkedin = `${out.sentYesterday} LinkedIn requests sent in 24h · ${out.queue} prospects waiting · ${tasks.due} messages due today`;
  const html = [
    `<div style="font-family:Arial,sans-serif;max-width:640px"><h2 style="margin:0">LeadRadar digest · ${pktDate()}</h2>`,
    `<p style="color:#475569">Last 24h: ${stats}</p>`,
    top.length ? '<h3>Top leads</h3><ol>' + top.map((l) => `<li style="margin-bottom:6px"><b>${l.score}</b> ${link(l.url, truncate(l.title, 110))}${l.status !== 'new' ? ` (${l.status})` : ''}<br><small style="color:#64748b">${e(l.reason ?? '')}</small></li>`).join('') + '</ol>' : '<p>No leads in the last 24h.</p>',
    followUps.length ? '<h3>Follow-ups due</h3><ul>' + followUps.map((l) => `<li>${link(l.url, truncate(l.title, 100))}</li>`).join('') + '</ul>' : '',
    morning ? `<div style="background:#f0fdf4;border:1px solid #bbf7d0;border-radius:10px;padding:12px;margin:12px 0"><b>☀️ LinkedIn: ${ready} prospects ready${need ? ` · ${need} need a person` : ''}</b><br>${e(morning)}${app ? `<br><a href="${e(app + '/outreach/queue?focus=1')}" style="display:inline-block;margin-top:8px;background:#16a34a;color:#fff;padding:8px 14px;border-radius:8px;text-decoration:none;font-weight:bold">Open Focus mode</a>` : ''}</div>` : '',
    `<h3>LinkedIn</h3><p>${linkedin}</p>`,
    app ? `<p>${link(app + '/outreach/queue', "Open today's queue")} · ${link(app + '/leads', 'All leads')}</p>` : '',
    '</div>',
  ].join('\n');
  const text = [`LeadRadar digest · ${pktDate()}`, `Last 24h: ${stats}`, ...(morning ? ['', morning, app ? `${app}/outreach/queue?focus=1` : ''] : []), '', ...top.map((l) => `${l.score}  ${truncate(l.title, 100)}\n    ${l.url}`), '', linkedin, app ? `${app}/outreach/queue` : ''].join('\n');
  return { subject: `LeadRadar · ${counts.hot} hot / ${counts.leads} leads · ${pktDate()}`, html, text, short: `${stats}\n${linkedin}` };
}

/** Old filtered rows only exist for dedupe; keep the free Neon DB small. */
export async function housekeeping() {
  const now = Date.now();
  const del = async (t: typeof schema.leads | typeof schema.llmCalls | typeof schema.errorLogs | typeof schema.jobRuns, where: ReturnType<typeof and>) =>
    (await db().delete(t).where(where).returning({ id: t.id })).length;
  return {
    filtered: await del(schema.leads, and(eq(schema.leads.aiState, 'filtered'), lt(schema.leads.createdAt, new Date(now - 21 * 86400_000)))),
    nonLeads: await del(schema.leads, and(eq(schema.leads.isLead, false), eq(schema.leads.status, 'new'), lt(schema.leads.createdAt, new Date(now - 45 * 86400_000)))),
    llmCalls: await del(schema.llmCalls, and(lt(schema.llmCalls.at, new Date(now - 3 * 86400_000)))),
    errors: await del(schema.errorLogs, and(lt(schema.errorLogs.createdAt, new Date(now - 30 * 86400_000)))),
    jobRuns: await del(schema.jobRuns, and(lt(schema.jobRuns.startedAt, new Date(now - 14 * 86400_000)))),
  };
}

/** Digest goes by email; if email isn't configured, a short summary is pushed via ntfy instead. */
export async function sendDigest() {
  const s = await getSettings();
  const cleanup = await housekeeping();
  const prep = await prepareQueue();
  if (!s.digestEnabled) return { sent: false, via: 'disabled', cleanup, prep };
  const d = await buildDigest(prep);
  if (hasEmail()) { await sendEmail(d.subject, d.html, d.text); return { sent: true, via: 'email', cleanup, prep }; }
  if (hasNtfy()) {
    await publishNtfy({ title: d.subject, message: d.short, tags: ['sunrise'], priority: 3, ...(appUrl().startsWith('https://') ? { click: appUrl() + '/leads' } : {}) });
    return { sent: true, via: 'ntfy', cleanup, prep };
  }
  return { sent: false, via: 'none', cleanup, prep };
}
