import { prospectLabel } from '@/lib/labels';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { asc, eq } from 'drizzle-orm';
import { db, schema } from '@/db';
import { commentsAction, deleteProspectAction, draftProspectAction, repliedAction, saveNoteAction, saveProspectAction } from '@/actions/outreach';
import CopyButton from '@/components/CopyButton';
import StageSelect from '@/components/StageSelect';
import Submit from '@/components/Submit';
import { Flash } from '@/components/ui';
import { fmtPkt } from '@/lib/time';

export default async function ProspectPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ msg?: string }> }) {
  const { id } = await params; const { msg } = await searchParams;
  const p = await db().query.prospects.findFirst({ where: eq(schema.prospects.id, Number(id)) });
  if (!p) notFound();
  const segs = await db().select().from(schema.segments);
  const tasks = await db().select().from(schema.outreachTasks).where(eq(schema.outreachTasks.prospectId, p.id)).orderBy(asc(schema.outreachTasks.dueAt));
  const path = `/outreach/p/${p.id}`;
  const timeline = ([['Request sent', p.requestSentAt], ['Connected', p.connectedAt], ['Messaged', p.messagedAt], ['Replied', p.repliedAt], ['Meeting', p.meetingAt], ['Closed', p.closedAt]] as const).filter(([, d]) => d);
  return (
    <>
      <Link href="/outreach/pipeline" className="text-sm text-slate-500">← Pipeline</Link>
      <Flash msg={msg} />
      <div className="card space-y-2">
        <div className="flex flex-wrap items-start gap-2">
          <div className="flex-1 min-w-0"><h1 className="font-bold text-lg">{prospectLabel(p)}</h1><div className="text-sm text-slate-600">{[p.title, p.company, p.city].filter(Boolean).join(' · ')}</div>
            <div className="text-xs text-slate-500">Variant {p.variant} · source {p.source}</div></div>
          <StageSelect id={p.id} stage={p.stage} className="input !w-auto" />
        </div>
        <div className="flex flex-wrap gap-1.5">
          {p.linkedinUrl && <a href={p.linkedinUrl} target="_blank" rel="noreferrer" className="btn-primary btn-sm">Open LinkedIn profile ↗</a>}
          <form action={repliedAction.bind(null, p.id)}><button className="btn-ghost btn-sm">They replied</button></form>
          <Link href={`/reply-helper?p=${p.id}`} className="btn-ghost btn-sm">Reply helper</Link>
        </div>
        {timeline.length > 0 && <div className="text-xs text-slate-500 flex flex-wrap gap-x-3">{timeline.map(([k, d]) => <span key={k}>{k}: {fmtPkt(d)}</span>)}</div>}
      </div>

      <div className="card space-y-2">
        <h2 className="font-semibold">Connection note</h2>
        {p.angle && <div className="text-xs bg-slate-50 rounded-lg p-2"><b>Angle:</b> {p.angle}</div>}
        {p.connectionNote && (
          <form action={saveNoteAction} className="space-y-1.5">
            <input type="hidden" name="id" value={p.id} /><input type="hidden" name="path" value={path} />
            <textarea name="note" defaultValue={p.connectionNote} maxLength={300} rows={3} className="input text-sm" />
            <div className="flex gap-1.5"><CopyButton text={p.connectionNote} className="btn-primary btn-sm" /><button className="btn-ghost btn-sm">Save edit</button></div>
          </form>
        )}
        <form action={draftProspectAction.bind(null, p.id, path)}><Submit className="btn-ghost btn-sm" pendingText="Drafting…">{p.connectionNote ? 'Redraft' : 'Draft note'}</Submit></form>
      </div>

      <div className="card space-y-2">
        <h2 className="font-semibold">Comment on their post</h2>
        <form action={commentsAction} className="space-y-2">
          <input type="hidden" name="id" value={p.id} /><input type="hidden" name="path" value={path} />
          <textarea name="post" rows={3} defaultValue={p.recentPost ?? ''} placeholder="Paste their post text" className="input text-sm" />
          <Submit className="btn-ghost btn-sm" pendingText="Writing…">Write 2 comments</Submit>
        </form>
        {p.commentOptions?.map((c, i) => <div key={i} className="rounded-lg border border-slate-200 p-2 flex gap-2 items-start text-sm"><p className="flex-1">{c}</p><CopyButton text={c} /></div>)}
      </div>

      {tasks.length > 0 && (
        <div className="card">
          <h2 className="font-semibold mb-1">Messages</h2>
          <ul className="text-sm space-y-2">{tasks.map((t) => (
            <li key={t.id} className="border-t border-slate-100 pt-2 first:border-0 first:pt-0">
              <div className="text-xs text-slate-500">{t.kind} · {t.status} · due {fmtPkt(t.dueAt)}{t.sentAt && ` · sent ${fmtPkt(t.sentAt)}`}</div>
              {t.body && <p className="whitespace-pre-wrap">{t.body}</p>}
            </li>))}</ul>
          <Link href="/outreach/tasks" className="text-sm text-brand font-semibold">Go to Messages →</Link>
        </div>
      )}

      <form action={saveProspectAction} className="card grid md:grid-cols-2 gap-3">
        <input type="hidden" name="id" value={p.id} />
        <div><label className="label">Title</label><input name="title" defaultValue={p.title} className="input" /></div>
        <div><label className="label">Company</label><input name="company" defaultValue={p.company} className="input" /></div>
        <div><label className="label">Industry</label><input name="industry" defaultValue={p.industry} className="input" /></div>
        <div><label className="label">City</label><input name="city" defaultValue={p.city} className="input" /></div>
        <div><label className="label">Segment</label><select name="segmentId" defaultValue={p.segmentId ?? ''} className="input"><option value="">—</option>{segs.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></div>
        <div className="md:col-span-2"><label className="label">Notes</label><textarea name="notes" defaultValue={p.notes} rows={3} className="input" /></div>
        <div><Submit>Save</Submit></div>
      </form>
      <form action={deleteProspectAction.bind(null, p.id)}><button className="btn-danger btn-sm">Delete prospect</button></form>
    </>
  );
}
