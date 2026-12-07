import type { LeadStatus, Stage } from '@/db/schema';

export function ScoreBadge({ score }: { score: number | null }) {
  if (score == null) return <span className="chip bg-slate-100 text-slate-500">—</span>;
  const c = score >= 85 ? 'bg-red-100 text-red-700' : score >= 70 ? 'bg-orange-100 text-orange-700' : score >= 40 ? 'bg-amber-50 text-amber-700' : 'bg-slate-100 text-slate-500';
  return <span className={`chip ${c} text-xs`}>{score}</span>;
}

const STATUS_C: Record<LeadStatus, string> = { new: 'bg-sky-100 text-sky-700', contacted: 'bg-violet-100 text-violet-700', skipped: 'bg-slate-100 text-slate-500', won: 'bg-green-100 text-green-700', lost: 'bg-rose-100 text-rose-700' };
export const StatusChip = ({ status }: { status: LeadStatus }) => <span className={`chip ${STATUS_C[status]}`}>{status}</span>;

export const STAGE_LABEL: Record<Stage, string> = {
  not_contacted: 'Not contacted', request_sent: 'Request sent', connected: 'Connected', messaged: 'Messaged',
  replied: 'Replied', meeting: 'Meeting', won: 'Won', lost: 'Lost',
};

export function Stat({ label, value, hint }: { label: string; value: React.ReactNode; hint?: React.ReactNode }) {
  return (
    <div className="card !p-3">
      <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">{label}</div>
      <div className="text-2xl font-bold text-slate-900 mt-0.5">{value}</div>
      {hint && <div className="text-xs text-slate-500 mt-0.5">{hint}</div>}
    </div>
  );
}

export function Empty({ title, children }: { title: string; children?: React.ReactNode }) {
  return <div className="card text-center py-10"><div className="font-semibold">{title}</div>{children && <div className="muted mt-1">{children}</div>}</div>;
}

export function Flash({ msg }: { msg?: string | null }) {
  if (!msg) return null;
  const bad = /^(error|failed)/i.test(msg);
  return <div className={`rounded-xl px-3 py-2 text-sm ${bad ? 'bg-red-50 text-red-700' : 'bg-green-50 text-green-800'}`}>{msg}</div>;
}
