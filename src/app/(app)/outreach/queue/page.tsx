import Link from 'next/link';
import { inArray } from 'drizzle-orm';
import { db, schema } from '@/db';
import { commentsAction, draftMissingAction, draftProspectAction, markSentAction, notAFitAction, saveNoteAction, setPersonAction } from '@/actions/outreach';
import { linkedinSearchUrl, needsPerson, prospectLabel } from '@/lib/labels';
import CopyButton from '@/components/CopyButton';
import FocusQueue, { OpenAndCopy } from '@/components/FocusQueue';
import Submit from '@/components/Submit';
import { Empty, Flash } from '@/components/ui';
import { todayQueue } from '@/outreach/service';

export default async function Queue({ searchParams }: { searchParams: Promise<{ msg?: string; focus?: string }> }) {
  const { msg, focus } = await searchParams;
  const q = await todayQueue();
  const segIds = [...new Set(q.items.map((p) => p.segmentId).filter((x): x is number => !!x))];
  const segs = segIds.length ? await db().select().from(schema.segments).where(inArray(schema.segments.id, segIds)) : [];
  const seg = (id: number | null) => segs.find((s) => s.id === id);
  const missing = q.items.filter((p) => !p.connectionNote && !needsPerson(p)).length;
  const noPerson = q.items.filter(needsPerson).length;
  const pct = Math.min(100, Math.round((q.sent / q.cap) * 100));

  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="h1 mr-auto">Today&apos;s LinkedIn queue</h1>
        {q.items.length > 0 && (focus
          ? <Link href="/outreach/queue" className="btn-ghost">List view</Link>
          : <Link href="/outreach/queue?focus=1" className="btn-primary">⚡ Focus mode</Link>)}
        {missing > 0 && <form action={draftMissingAction}><Submit pendingText="Drafting…">Draft {missing} missing notes</Submit></form>}
      </div>
      <Flash msg={msg} />
      <div className="card space-y-2">
        <div className="flex justify-between text-sm"><span><b>{q.sent}</b> of {q.cap} sent today</span><span className="text-slate-500">{q.backlog} more waiting · hard max {q.hardMax}/day</span></div>
        <div className="h-2 rounded-full bg-slate-100 overflow-hidden"><div className="h-full bg-brand" style={{ width: `${pct}%` }} /></div>
        {noPerson > 0 && <p className="text-xs text-amber-700"><b>{noPerson}</b> companies need a person: tap <b>Find on LinkedIn</b>, open the right profile, paste the name and profile link here.</p>}
        <p className="text-xs text-slate-500">Nothing is sent automatically. Open the profile, paste the note, send it yourself, then tap <b>Sent</b>.</p>
      </div>
      {focus && q.items.length > 0 ? (
        <FocusQueue cap={q.cap} sent={q.sent} items={q.items.map((p) => {
          const s = seg(p.segmentId);
          return { id: p.id, name: p.name, company: p.company, title: p.title, searchUrl: linkedinSearchUrl(p), headline: [p.title, p.company].filter(Boolean).join(' · '),
            meta: [s?.name, p.city, `variant ${p.variant}`].filter(Boolean).join(' · '),
            url: p.linkedinUrl, note: p.connectionNote ?? '', angle: p.angle };
        })} />
      ) : q.items.length === 0 ? (
        <Empty title={q.sent >= q.cap ? 'Done for today 🎉' : 'Queue is empty'}>{q.sent >= q.cap ? 'Daily cap reached. Come back tomorrow.' : <>Import prospects on the <Link className="text-brand" href="/outreach/import">Import</Link> page.</>}</Empty>
      ) : q.items.map((p) => {
        const s = seg(p.segmentId);
        if (needsPerson(p)) return (
          <div key={p.id} className="card space-y-3 border-amber-200">
            <div className="flex items-start gap-2">
              <div className="min-w-0 flex-1">
                <Link href={`/outreach/p/${p.id}`} className="font-semibold hover:text-brand">{p.company}</Link>
                <div className="text-sm text-amber-700">Find the {p.title || 'owner'} on LinkedIn</div>
                <div className="text-xs text-slate-500">{[s?.name, p.city].filter(Boolean).join(' · ')}</div>
              </div>
              <a href={linkedinSearchUrl(p)} target="_blank" rel="noreferrer" className="btn-primary btn-sm">Find on LinkedIn ↗</a>
            </div>
            {p.notes && <div className="text-xs bg-slate-50 rounded-lg p-2">{p.notes}</div>}
            <form action={setPersonAction} className="grid sm:grid-cols-[1fr_1.4fr_auto] gap-1.5">
              <input type="hidden" name="id" value={p.id} />
              <input name="name" required placeholder="Person's full name" className="input text-sm" />
              <input name="url" required placeholder="https://www.linkedin.com/in/…" className="input text-sm" />
              <Submit className="btn-primary btn-sm" pendingText="Saving…">Save + draft note</Submit>
            </form>
            <form action={notAFitAction.bind(null, p.id)}><button className="btn-ghost btn-sm">Not a fit</button></form>
          </div>
        );
        return (
          <div key={p.id} className="card space-y-3">
            <div className="flex items-start gap-2">
              <div className="min-w-0 flex-1">
                <Link href={`/outreach/p/${p.id}`} className="font-semibold hover:text-brand">{p.name}</Link>
                <div className="text-sm text-slate-600">{[p.title, p.company].filter(Boolean).join(' · ')}</div>
                <div className="text-xs text-slate-500">{[s?.name, p.city, `variant ${p.variant}`].filter(Boolean).join(' · ')}</div>
              </div>
              <OpenAndCopy url={p.linkedinUrl} note={p.connectionNote ?? ''} className="btn-ghost btn-sm" />
            </div>
            {p.angle && <div className="text-xs bg-slate-50 rounded-lg p-2"><b>Angle:</b> {p.angle}</div>}
            {s?.offer && <div className="text-xs text-slate-500"><b>Offer:</b> {s.offer}</div>}
            {p.connectionNote ? (
              <form action={saveNoteAction} className="space-y-1.5">
                <input type="hidden" name="id" value={p.id} />
                <textarea name="note" defaultValue={p.connectionNote} maxLength={300} rows={3} className="input text-sm" />
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className={`text-xs ${p.connectionNote.length > 300 ? 'text-red-600' : 'text-slate-400'}`}>{p.connectionNote.length}/300</span>
                  <CopyButton text={p.connectionNote} label="Copy note" className="btn-primary btn-sm" />
                  <button className="btn-ghost btn-sm">Save edit</button>
                </div>
              </form>
            ) : null}
            <div className="flex flex-wrap gap-1.5">
              <form action={draftProspectAction.bind(null, p.id, '/outreach/queue')}><Submit className="btn-ghost btn-sm" pendingText="Drafting…">{p.connectionNote ? 'Redraft' : 'Draft note'}</Submit></form>
              <form action={markSentAction.bind(null, p.id)}><Submit className="btn-primary btn-sm" pendingText="Saving…">✓ Sent</Submit></form>
              <form action={notAFitAction.bind(null, p.id)}><button className="btn-ghost btn-sm">Not a fit</button></form>
            </div>
            <details className="text-sm" open={!!p.commentOptions?.length}>
              <summary className="cursor-pointer text-slate-600 font-medium">Comment on their recent post</summary>
              <form action={commentsAction} className="space-y-2 mt-2">
                <input type="hidden" name="id" value={p.id} />
                <textarea name="post" rows={3} defaultValue={p.recentPost ?? ''} placeholder="Paste their post text here" className="input text-sm" />
                <Submit className="btn-ghost btn-sm" pendingText="Writing…">Write 2 comments</Submit>
              </form>
              {p.commentOptions?.map((c, i) => (
                <div key={i} className="mt-2 rounded-lg border border-slate-200 p-2 flex gap-2 items-start"><p className="flex-1">{c}</p><CopyButton text={c} /></div>
              ))}
            </details>
          </div>
        );
      })}
      {q.doneToday.length > 0 && (
        <div className="card">
          <h2 className="font-semibold mb-1">Sent today</h2>
          <ul className="text-sm text-slate-600 space-y-0.5">{q.doneToday.map((p) => <li key={p.id}>✓ <Link className="hover:text-brand" href={`/outreach/p/${p.id}`}>{prospectLabel(p)}</Link> · {p.company}</li>)}</ul>
        </div>
      )}
    </>
  );
}
