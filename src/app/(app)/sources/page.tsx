import { asc } from 'drizzle-orm';
import { db, schema } from '@/db';
import { addSource, deleteSource, testSource, toggleSource } from '@/actions/radar';
import Submit from '@/components/Submit';
import { Flash } from '@/components/ui';
import { timeAgo } from '@/lib/time';

const KIND = { reddit: 'Reddit', hn: 'Hacker News', rss: 'RSS' } as const;

export default async function Sources({ searchParams }: { searchParams: Promise<{ msg?: string }> }) {
  const { msg } = await searchParams;
  const list = await db().select().from(schema.sources).orderBy(asc(schema.sources.kind), asc(schema.sources.id));
  return (
    <>
      <h1 className="h1">Sources</h1>
      <Flash msg={msg} />
      <form action={addSource} className="card space-y-3">
        <h2 className="font-semibold">Add a source</h2>
        <div className="grid md:grid-cols-4 gap-2">
          <div><label className="label">Type</label><select name="kind" className="input" defaultValue="rss">
            <option value="rss">RSS / Atom feed (Google Alerts, job boards…)</option><option value="reddit">Reddit</option><option value="hn">Hacker News</option></select></div>
          <div className="md:col-span-2"><label className="label">Feed URL · subreddit · HN query</label><input name="value" className="input" placeholder="https://www.google.com/alerts/feeds/… or forhire or need a developer" /></div>
          <div><label className="label">Name (optional)</label><input name="name" className="input" /></div>
          <div className="md:col-span-3"><label className="label">Reddit search query (optional, Reddit only)</label><input name="query" className="input" placeholder='e.g. "whatsapp bot" OR chatbot' /></div>
          <div className="flex items-end"><Submit pendingText="Adding & testing…">Add & test</Submit></div>
        </div>
        <p className="text-xs text-slate-500">For Hacker News enter <code>freelancer-thread</code> to follow the monthly “Freelancer? Seeking freelancer?” thread. Any site with a public RSS feed can be added without code.</p>
      </form>
      <div className="space-y-2">
        {list.map((s) => (
          <div key={s.id} className={`card flex flex-wrap items-center gap-2 ${s.enabled ? '' : 'opacity-60'}`}>
            <span className="chip bg-slate-100 text-slate-600">{KIND[s.kind]}</span>
            <div className="min-w-0 flex-1">
              <div className="font-medium">{s.name}</div>
              <div className="text-xs text-slate-500 break-all">{s.config.url ?? [s.config.subreddit && `r/${s.config.subreddit}`, s.config.query && `"${s.config.query}"`, s.config.thread && 'monthly freelancer thread'].filter(Boolean).join(' · ')}</div>
              <div className="text-xs text-slate-500">Last run {timeAgo(s.lastRunAt)} · {s.itemsTotal} items stored{s.lastError && <span className="text-red-600"> · {s.lastError}</span>}</div>
            </div>
            <form action={testSource.bind(null, s.id)}><Submit className="btn-ghost btn-sm" pendingText="Fetching…">Fetch now</Submit></form>
            <form action={toggleSource.bind(null, s.id, !s.enabled)}><button className="btn-ghost btn-sm">{s.enabled ? 'Disable' : 'Enable'}</button></form>
            <form action={deleteSource.bind(null, s.id)}><button className="btn-danger btn-sm">Delete</button></form>
          </div>
        ))}
      </div>
    </>
  );
}
