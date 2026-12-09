import { prospectLabel } from '@/lib/labels';
import Link from 'next/link';
import { desc } from 'drizzle-orm';
import { db, schema } from '@/db';
import { STAGES } from '@/db/schema';
import StageSelect from '@/components/StageSelect';
import { STAGE_LABEL } from '@/components/ui';
import { timeAgo } from '@/lib/time';

const COLOR: Record<string, string> = {
  not_contacted: 'border-t-slate-300', request_sent: 'border-t-sky-400', connected: 'border-t-indigo-400', messaged: 'border-t-violet-400',
  replied: 'border-t-amber-400', meeting: 'border-t-orange-500', won: 'border-t-green-500', lost: 'border-t-rose-400',
};

export default async function Pipeline({ searchParams }: { searchParams: Promise<{ q?: string; seg?: string }> }) {
  const sp = await searchParams;
  const all = await db().select().from(schema.prospects).orderBy(desc(schema.prospects.updatedAt)).limit(1500);
  const segs = await db().select().from(schema.segments);
  const q = (sp.q ?? '').toLowerCase();
  const list = all.filter((p) => (!q || `${p.name} ${p.company} ${p.title}`.toLowerCase().includes(q)) && (!sp.seg || String(p.segmentId) === sp.seg));
  return (
    <>
      <div className="flex flex-wrap items-end gap-2">
        <h1 className="h1 mr-auto">Pipeline</h1>
        <form className="flex gap-2">
          <select name="seg" defaultValue={sp.seg ?? ''} className="input !w-auto"><option value="">All segments</option>{segs.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select>
          <input name="q" defaultValue={sp.q ?? ''} placeholder="Search" className="input !w-40" /><button className="btn-ghost">Filter</button>
        </form>
      </div>
      <div className="flex gap-3 overflow-x-auto pb-3 snap-x -mx-4 px-4">
        {STAGES.map((stage) => {
          const items = list.filter((p) => p.stage === stage);
          return (
            <section key={stage} className={`snap-start shrink-0 w-[78vw] sm:w-64 rounded-2xl bg-slate-100 border-t-4 ${COLOR[stage]} p-2`}>
              <div className="flex justify-between px-1 pb-2 text-sm font-semibold"><span>{STAGE_LABEL[stage]}</span><span className="text-slate-500">{items.length}</span></div>
              <div className="space-y-2 max-h-[70vh] overflow-y-auto">
                {items.slice(0, 100).map((p) => (
                  <div key={p.id} className="bg-white rounded-xl p-2.5 shadow-sm space-y-1.5">
                    <Link href={`/outreach/p/${p.id}`} className="font-medium text-sm hover:text-brand block">{prospectLabel(p)}</Link>
                    <div className="text-xs text-slate-500 truncate">{[p.company, segs.find((s) => s.id === p.segmentId)?.name].filter(Boolean).join(' · ')}</div>
                    <div className="flex items-center gap-1.5"><span className="chip bg-slate-100 text-slate-600">{p.variant}</span><span className="text-[11px] text-slate-400">{timeAgo(p.updatedAt)}</span></div>
                    <StageSelect id={p.id} stage={p.stage} />
                  </div>
                ))}
                {items.length > 100 && <div className="text-xs text-center text-slate-500">+{items.length - 100} more (use search)</div>}
              </div>
            </section>
          );
        })}
      </div>
    </>
  );
}
