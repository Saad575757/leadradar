import Link from 'next/link';
import { notFound } from 'next/navigation';
import { eq } from 'drizzle-orm';
import { db, schema } from '@/db';
import { LEAD_STATUSES } from '@/db/schema';
import { reclassifyLead, saveLead } from '@/actions/radar';
import CopyButton from '@/components/CopyButton';
import Submit from '@/components/Submit';
import { Flash, ScoreBadge, StatusChip } from '@/components/ui';
import { serviceLabel } from '@/lib/labels';
import { fmtPkt, pktDate } from '@/lib/time';

export default async function LeadPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ msg?: string }> }) {
  const { id } = await params; const { msg } = await searchParams;
  const l = await db().query.leads.findFirst({ where: eq(schema.leads.id, Number(id)) });
  if (!l) notFound();
  return (
    <>
      <Link href="/leads" className="text-sm text-slate-500">← Leads</Link>
      <Flash msg={msg} />
      <div className="card space-y-3">
        <div className="flex gap-3 items-start"><ScoreBadge score={l.score} /><h1 className="font-bold text-lg leading-snug flex-1">{l.title}</h1><StatusChip status={l.status} /></div>
        <div className="text-xs text-slate-500 flex flex-wrap gap-x-3">
          <span>{l.sourceName}</span>{l.author && <span>{l.author}</span>}<span>Posted {fmtPkt(l.postedAt)}</span>
          <span>{serviceLabel(l.serviceType)}</span>{l.urgency && <span>Urgency: {l.urgency}</span>}{l.budgetHint && <span>💰 {l.budgetHint}</span>}{l.region && <span>🌍 {l.region}</span>}
          <span>Classified by {l.classifiedBy ?? '—'}</span>
        </div>
        {l.reason && <p className="text-sm bg-slate-50 rounded-xl p-3"><b>Why:</b> {l.reason}</p>}
        <div className="flex flex-wrap gap-2">
          <a href={l.url} target="_blank" rel="noreferrer" className="btn-primary">Open post ↗</a>
          <form action={reclassifyLead.bind(null, l.id)}><Submit className="btn-ghost" pendingText="Asking AI…">Re-classify</Submit></form>
        </div>
      </div>
      {l.suggestedReply && (
        <div className="card space-y-2">
          <div className="flex items-center"><h2 className="font-semibold mr-auto">Suggested reply</h2><CopyButton text={l.suggestedReply} /></div>
          <p className="whitespace-pre-wrap text-sm">{l.suggestedReply}</p>
        </div>
      )}
      <form action={saveLead} className="card grid md:grid-cols-3 gap-3">
        <input type="hidden" name="id" value={l.id} />
        <div><label className="label">Status</label><select name="status" defaultValue={l.status} className="input">{LEAD_STATUSES.map((s) => <option key={s}>{s}</option>)}</select></div>
        <div><label className="label">Follow-up date</label><input type="date" name="followUpAt" defaultValue={l.followUpAt ? pktDate(l.followUpAt) : ''} className="input" /></div>
        <div className="md:col-span-3"><label className="label">Notes</label><textarea name="notes" rows={3} defaultValue={l.notes ?? ''} className="input" /></div>
        <div><Submit>Save</Submit></div>
      </form>
      <div className="card"><h2 className="font-semibold mb-2">Post</h2><p className="whitespace-pre-wrap text-sm text-slate-700 break-words">{l.body || '(no body)'}</p></div>
    </>
  );
}
