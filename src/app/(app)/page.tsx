import Link from 'next/link';
import { and, desc, eq, gte, lte, sql } from 'drizzle-orm';
import { db, schema } from '@/db';
import { hasAI, hasEmail, hasNtfy } from '@/env';
import { classifyNow, clearErrors, runRadarNow } from '@/actions/radar';
import Submit from '@/components/Submit';
import { Flash, ScoreBadge, Stat, StatusChip } from '@/components/ui';
import { usage } from '@/ai/llm';
import { getSettings } from '@/lib/settings';
import { startOfPktDay, timeAgo } from '@/lib/time';
import { truncate } from '@/lib/text';

export default async function Home({ searchParams }: { searchParams: Promise<{ msg?: string }> }) {
  const { msg } = await searchParams;
  const s = await getSettings();
  const L = schema.leads;
  const today = startOfPktDay();
  const week = new Date(Date.now() - 7 * 86400_000);
  const [c] = await db().select({
    scannedToday: sql<number>`count(*) filter (where ${L.createdAt} >= ${today})::int`,
    leadsToday: sql<number>`count(*) filter (where ${L.createdAt} >= ${today} and ${L.isLead})::int`,
    hotWeek: sql<number>`count(*) filter (where ${L.createdAt} >= ${week} and ${L.isLead} and ${L.score} >= ${s.scoreThreshold})::int`,
    pending: sql<number>`count(*) filter (where ${L.aiState} = 'pending')::int`,
    won: sql<number>`count(*) filter (where ${L.status} = 'won')::int`,
  }).from(L);
  const hot = await db().select().from(L).where(and(eq(L.isLead, true), gte(L.score, s.scoreThreshold), eq(L.status, 'new'))).orderBy(desc(L.createdAt)).limit(6);
  const followUps = await db().select().from(L).where(and(lte(L.followUpAt, new Date(Date.now() + 86400_000)), eq(L.status, 'contacted'))).limit(5);
  const runs = await db().select().from(schema.jobRuns).orderBy(desc(schema.jobRuns.startedAt)).limit(5);
  const errors = await db().select().from(schema.errorLogs)
    .where(gte(schema.errorLogs.createdAt, new Date(Date.now() - 86400_000)))
    .orderBy(desc(schema.errorLogs.createdAt)).limit(5);
  const [o] = await db().select({
    sentToday: sql<number>`count(*) filter (where ${schema.prospects.requestSentAt} >= ${today})::int`,
    waiting: sql<number>`count(*) filter (where ${schema.prospects.stage} = 'not_contacted')::int`,
  }).from(schema.prospects);
  const [t] = await db().select({ due: sql<number>`count(*)::int` }).from(schema.outreachTasks)
    .where(and(eq(schema.outreachTasks.status, 'pending'), lte(schema.outreachTasks.dueAt, new Date())));
  const u = await usage();

  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="h1 mr-auto">Today</h1>
        <form action={classifyNow}><Submit className="btn-ghost" pendingText="Classifying…">Classify queue</Submit></form>
        <form action={runRadarNow}><Submit pendingText="Scanning sources…">Run radar now</Submit></form>
      </div>
      <Flash msg={msg} />
      {(!hasAI() || (!hasNtfy() && !hasEmail())) && (
        <div className="rounded-xl bg-amber-50 border border-amber-200 px-3 py-2 text-sm text-amber-800">
          {!hasAI() && <div>No AI key (OPENROUTER_API_KEY): leads are scored by keywords only and drafts use templates.</div>}
          {!hasNtfy() && !hasEmail() && <div>No NTFY_TOPIC or SMTP settings: hot-lead alerts and the daily digest are off.</div>}
        </div>
      )}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <Stat label="Leads today" value={c.leadsToday} hint={`${c.scannedToday} posts scanned`} />
        <Stat label={`Hot (≥${s.scoreThreshold}) · 7d`} value={c.hotWeek} hint={`${c.won} won all-time`} />
        <Stat label="AI queue" value={c.pending} hint={`AI calls ${u.day}/${u.rpd} today · ${u.minute}/${u.rpm} per min`} />
        <Stat label="LinkedIn today" value={`${o.sentToday}/${s.dailyConnectCap}`} hint={<Link className="text-brand font-semibold" href="/outreach/tasks">{t.due} messages due</Link>} />
      </div>

      <section className="space-y-2">
        <div className="flex items-center"><h2 className="font-semibold mr-auto">New hot leads</h2><Link href="/leads" className="text-sm text-brand font-semibold">All leads →</Link></div>
        {hot.length === 0 ? <div className="card muted">Nothing hot waiting. Run the radar or lower the threshold in Settings.</div> :
          hot.map((l) => (
            <Link key={l.id} href={`/leads/${l.id}`} className="card flex gap-3 items-start hover:border-brand">
              <ScoreBadge score={l.score} />
              <div className="min-w-0"><div className="font-medium leading-snug">{truncate(l.title, 120)}</div><div className="text-xs text-slate-500 mt-0.5">{l.sourceName} · {timeAgo(l.postedAt ?? l.createdAt)} · {l.reason}</div></div>
            </Link>
          ))}
      </section>

      {followUps.length > 0 && (
        <section className="space-y-2">
          <h2 className="font-semibold">Follow-ups due</h2>
          {followUps.map((l) => <Link key={l.id} href={`/leads/${l.id}`} className="card flex gap-2 items-center"><StatusChip status={l.status} /><span className="truncate">{l.title}</span></Link>)}
        </section>
      )}

      <div className="grid md:grid-cols-2 gap-4">
        <section className="card">
          <h2 className="font-semibold mb-2">Recent job runs</h2>
          {runs.length === 0 ? <p className="muted">No runs yet.</p> : (
            <ul className="text-sm space-y-1.5">{runs.map((r) => (
              <li key={r.id} className="flex gap-2"><span className={r.ok ? 'text-green-600' : r.ok === false ? 'text-red-600' : 'text-slate-400'}>{r.ok ? '●' : r.ok === false ? '●' : '○'}</span>
                <span className="font-medium">{r.job}</span><span className="text-slate-500">{timeAgo(r.startedAt)}</span>
                <span className="text-slate-500 truncate">{r.error ?? summarize(r.stats)}</span></li>))}</ul>)}
        </section>
        <section className="card">
          <div className="flex items-center mb-2">
            <h2 className="font-semibold mr-auto">Errors · last 24h</h2>
            {errors.length > 0 && <form action={clearErrors}><Submit className="btn-ghost" pendingText="Clearing…">Clear</Submit></form>}
          </div>
          {errors.length === 0 ? <p className="muted">No errors 🎉</p> : (
            <ul className="text-sm space-y-1.5">{errors.map((x) => <li key={x.id}><span className="font-medium">{x.scope}</span> <span className="text-slate-500">{timeAgo(x.createdAt)}</span><div className="text-red-700 text-xs break-words">{x.message}</div></li>)}</ul>)}
        </section>
      </div>
      <p className="text-xs text-slate-400">{o.waiting} prospects waiting in the LinkedIn queue.</p>
    </>
  );
}

function summarize(stats: unknown): string {
  const s = stats as { fetched?: { inserted?: number }; classified?: { ai?: number; heuristic?: number }; notified?: { sent?: number } } | null;
  if (!s?.fetched) return '';
  return `${s.fetched.inserted ?? 0} new · ${(s.classified?.ai ?? 0) + (s.classified?.heuristic ?? 0)} classified · ${s.notified?.sent ?? 0} alerts`;
}
