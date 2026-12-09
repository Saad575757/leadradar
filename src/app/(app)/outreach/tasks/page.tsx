import { prospectLabel } from '@/lib/labels';
import Link from 'next/link';
import { draftDueTasksAction, draftTaskAction, repliedAction, skipTaskAction, taskSentAction } from '@/actions/outreach';
import CopyButton from '@/components/CopyButton';
import Submit from '@/components/Submit';
import { Empty, Flash } from '@/components/ui';
import { dueTasks, upcomingTasks } from '@/outreach/service';
import { fmtPkt } from '@/lib/time';

const KIND = { welcome: 'Welcome', followup_3: 'Day 3 follow-up', followup_7: 'Day 7 follow-up' } as const;

export default async function Tasks({ searchParams }: { searchParams: Promise<{ msg?: string }> }) {
  const { msg } = await searchParams;
  const due = await dueTasks(0);
  const upcoming = await upcomingTasks();
  const missing = due.filter((r) => !r.task.body).length;
  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="h1 mr-auto">Messages due</h1>
        {missing > 0 && <form action={draftDueTasksAction}><Submit pendingText="Drafting…">Draft {missing} messages</Submit></form>}
      </div>
      <Flash msg={msg} />
      {due.length === 0 ? <Empty title="No messages due">Import new connections to start welcome flows.</Empty> : due.map(({ task: t, prospect: p }) => (
        <div key={t.id} className="card space-y-2">
          <div className="flex items-start gap-2">
            <div className="flex-1 min-w-0">
              <span className="chip bg-violet-100 text-violet-700 mr-2">{KIND[t.kind]}</span>
              <Link href={`/outreach/p/${p.id}`} className="font-semibold hover:text-brand">{prospectLabel(p)}</Link>
              <div className="text-sm text-slate-600">{[p.title, p.company].filter(Boolean).join(' · ')}</div>
              <div className="text-xs text-slate-500">Due {fmtPkt(t.dueAt)} · variant {t.variant}</div>
            </div>
            {p.linkedinUrl && <a href={p.linkedinUrl} target="_blank" rel="noreferrer" className="btn-ghost btn-sm">Open profile ↗</a>}
          </div>
          {t.body ? (
            <form action={taskSentAction} className="space-y-1.5">
              <input type="hidden" name="taskId" value={t.id} />
              <textarea name="body" defaultValue={t.body} rows={5} className="input text-sm" />
              <div className="flex flex-wrap gap-1.5">
                <CopyButton text={t.body} label="Copy message" className="btn-primary btn-sm" />
                <Submit className="btn-ghost btn-sm" pendingText="Saving…">✓ Sent</Submit>
              </div>
            </form>
          ) : <form action={draftTaskAction.bind(null, t.id)}><Submit className="btn-ghost btn-sm" pendingText="Drafting…">Draft message</Submit></form>}
          <div className="flex flex-wrap gap-1.5 border-t border-slate-100 pt-2">
            {t.body && <form action={draftTaskAction.bind(null, t.id)}><Submit className="btn-ghost btn-sm" pendingText="Drafting…">Redraft</Submit></form>}
            <form action={repliedAction.bind(null, p.id)}><button className="btn-ghost btn-sm">They replied (stop sequence)</button></form>
            <form action={skipTaskAction.bind(null, t.id)}><button className="btn-ghost btn-sm">Skip</button></form>
          </div>
        </div>
      ))}
      {upcoming.length > 0 && (
        <div className="card">
          <h2 className="font-semibold mb-1">Coming up</h2>
          <ul className="text-sm space-y-1">{upcoming.map(({ task: t, prospect: p }) => (
            <li key={t.id} className="flex gap-2"><span className="text-slate-500 w-28 shrink-0">{fmtPkt(t.dueAt)}</span><span>{KIND[t.kind]} · <Link className="hover:text-brand" href={`/outreach/p/${p.id}`}>{p.name}</Link></span></li>
          ))}</ul>
        </div>
      )}
    </>
  );
}
