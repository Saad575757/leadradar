'use client';
import { useState, useTransition } from 'react';
import { applyStageAction, replyHelperAction } from '@/actions/outreach';
import type { ReplyAdvice } from '@/ai/drafts';
import type { Stage } from '@/db/schema';
import CopyButton from './CopyButton';
import { STAGE_LABEL } from './ui';

type Opt = { id: number; label: string };
const INTENT_C = { hot: 'bg-red-100 text-red-700', warm: 'bg-amber-100 text-amber-700', cold: 'bg-slate-100 text-slate-600', not_interested: 'bg-slate-200 text-slate-600' } as const;

export default function ReplyHelper({ prospects, initial }: { prospects: Opt[]; initial: number | null }) {
  const [reply, setReply] = useState('');
  const [pid, setPid] = useState<number | null>(initial);
  const [res, setRes] = useState<ReplyAdvice | null>(null);
  const [err, setErr] = useState('');
  const [applied, setApplied] = useState('');
  const [pending, start] = useTransition();
  const stage = res?.suggested_stage as Stage | undefined;

  return (
    <div className="space-y-4">
      <div className="card space-y-3">
        <div><label className="label">Prospect (optional, gives the AI context)</label>
          <select className="input" value={pid ?? ''} onChange={(e) => setPid(e.target.value ? Number(e.target.value) : null)}>
            <option value="">— none —</option>{prospects.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
          </select></div>
        <div><label className="label">Their reply</label><textarea className="input" rows={6} value={reply} onChange={(e) => setReply(e.target.value)} placeholder="Paste the prospect's message" /></div>
        <button className="btn-primary" disabled={pending || !reply.trim()} onClick={() => start(async () => {
          setErr(''); setApplied('');
          const r = await replyHelperAction(reply, pid);
          if (r.ok) setRes(r.advice); else { setRes(null); setErr(r.error); }
        })}>{pending ? 'Thinking…' : 'Suggest next message'}</button>
        {err && <p className="text-sm text-red-600">{err}</p>}
      </div>
      {res && (
        <div className="card space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className={`chip ${INTENT_C[res.intent]}`}>{res.intent.replace('_', ' ')}</span>
            <span className="text-xs text-slate-500">{res.by === 'template' ? 'keyword analysis (no AI key)' : 'AI'}</span>
          </div>
          <div>
            <div className="flex items-center"><h3 className="font-semibold mr-auto">Suggested next message</h3><CopyButton text={res.next_message} className="btn-primary btn-sm" /></div>
            <p className="whitespace-pre-wrap text-sm mt-1">{res.next_message}</p>
          </div>
          {res.buying_signals.length > 0 && <div><h3 className="font-semibold text-sm">🔥 Buying signals</h3><ul className="list-disc pl-5 text-sm">{res.buying_signals.map((s, i) => <li key={i}>{s}</li>)}</ul></div>}
          {res.objections.length > 0 && <div><h3 className="font-semibold text-sm">Objections to address</h3><ul className="list-disc pl-5 text-sm">{res.objections.map((s, i) => <li key={i}>{s}</li>)}</ul></div>}
          {res.reasoning && <p className="text-xs text-slate-500">{res.reasoning}</p>}
          {pid && stage && stage in STAGE_LABEL && (
            <button className="btn-ghost btn-sm" disabled={pending || !!applied} onClick={() => start(async () => { await applyStageAction(pid, stage); setApplied(stage); })}>
              {applied ? `Moved to ${STAGE_LABEL[stage]} ✓` : `Move prospect to “${STAGE_LABEL[stage]}”`}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
