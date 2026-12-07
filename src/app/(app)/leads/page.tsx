import Link from 'next/link';
import { and, desc, eq, gte, ilike, or, type SQL } from 'drizzle-orm';
import { db, schema } from '@/db';
import { LEAD_STATUSES, type LeadStatus, type SourceKind } from '@/db/schema';
import { setLeadStatus } from '@/actions/radar';
import CopyButton from '@/components/CopyButton';
import { Empty, ScoreBadge, StatusChip } from '@/components/ui';
import { serviceLabel } from '@/lib/labels';
import { timeAgo } from '@/lib/time';
import { truncate } from '@/lib/text';

type SP = { status?: string; source?: string; min?: string; q?: string; view?: string; sort?: string };

export default async function Leads({ searchParams }: { searchParams: Promise<SP> }) {
  const sp = await searchParams;
  const L = schema.leads;
  const view = sp.view ?? 'leads';
  const where: (SQL | undefined)[] = [];
  if (view === 'leads') where.push(eq(L.isLead, true));
  else if (view === 'all') where.push(eq(L.aiState, 'done'));
  else if (view === 'pending') where.push(or(eq(L.aiState, 'pending'), eq(L.aiState, 'failed')));
  else if (view === 'filtered') where.push(eq(L.aiState, 'filtered'));
  if (sp.status && LEAD_STATUSES.includes(sp.status as LeadStatus)) where.push(eq(L.status, sp.status as LeadStatus));
  if (sp.source) where.push(eq(L.sourceKind, sp.source as SourceKind));
  if (sp.min) where.push(gte(L.score, Number(sp.min)));
  if (sp.q) where.push(or(ilike(L.title, `%${sp.q}%`), ilike(L.body, `%${sp.q}%`)));
  const rows = await db().select().from(L).where(and(...where))
    .orderBy(...(sp.sort === 'new' ? [desc(L.createdAt)] : [desc(L.score), desc(L.createdAt)])).limit(100);

  return (
    <>
      <h1 className="h1">Leads</h1>
      <form className="card grid grid-cols-2 md:grid-cols-6 gap-2 items-end">
        <div><label className="label">View</label><select name="view" defaultValue={view} className="input">
          <option value="leads">AI: leads</option><option value="all">All classified</option><option value="pending">Waiting for AI</option><option value="filtered">Keyword-filtered</option></select></div>
        <div><label className="label">Status</label><select name="status" defaultValue={sp.status ?? ''} className="input"><option value="">Any</option>{LEAD_STATUSES.map((s) => <option key={s}>{s}</option>)}</select></div>
        <div><label className="label">Source</label><select name="source" defaultValue={sp.source ?? ''} className="input"><option value="">Any</option><option value="reddit">Reddit</option><option value="hn">Hacker News</option><option value="rss">RSS</option></select></div>
        <div><label className="label">Min score</label><input name="min" type="number" min={0} max={100} defaultValue={sp.min ?? ''} className="input" /></div>
        <div><label className="label">Sort</label><select name="sort" defaultValue={sp.sort ?? 'score'} className="input"><option value="score">Score</option><option value="new">Newest</option></select></div>
        <div className="col-span-2 md:col-span-1 flex gap-2"><input name="q" defaultValue={sp.q ?? ''} placeholder="Search" className="input" /><button className="btn-primary">Go</button></div>
      </form>
      {rows.length === 0 ? <Empty title="No leads match">Try another view or run the radar from Home.</Empty> : (
        <div className="space-y-2">
          {rows.map((l) => (
            <div key={l.id} className="card space-y-2">
              <div className="flex gap-3 items-start">
                <ScoreBadge score={l.score} />
                <div className="min-w-0 flex-1">
                  <Link href={`/leads/${l.id}`} className="font-medium leading-snug hover:text-brand">{truncate(l.title, 160)}</Link>
                  <div className="text-xs text-slate-500 mt-0.5 flex flex-wrap gap-x-2">
                    <span>{l.sourceName}</span><span>{timeAgo(l.postedAt ?? l.createdAt)}</span>
                    {l.serviceType && <span>{serviceLabel(l.serviceType)}</span>}{l.budgetHint && <span>💰 {l.budgetHint}</span>}{l.region && <span>🌍 {l.region}</span>}
                    {l.classifiedBy === 'heuristic' && <span className="text-amber-600">keywords only</span>}
                  </div>
                  {l.reason && <div className="text-sm text-slate-600 mt-1">{l.reason}</div>}
                </div>
                <StatusChip status={l.status} />
              </div>
              <div className="flex flex-wrap gap-1.5">
                <a href={l.url} target="_blank" rel="noreferrer" className="btn-ghost btn-sm">Open post ↗</a>
                {l.suggestedReply && <CopyButton text={l.suggestedReply} label="Copy reply" />}
                {(['contacted', 'skipped', 'won', 'lost'] as const).filter((s) => s !== l.status).map((s) => (
                  <form key={s} action={setLeadStatus.bind(null, l.id, s)}><button className="btn-ghost btn-sm capitalize">{s}</button></form>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </>
  );
}
