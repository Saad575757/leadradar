import { importConnectionsAction, importProspectsAction } from '@/actions/outreach';
import Submit from '@/components/Submit';
import { Flash } from '@/components/ui';

const SAMPLE = `name,title,company,linkedin url,industry,city,notes
Ayesha Khan,Sales Director,Prime Realty,https://www.linkedin.com/in/ayesha-khan-example,Real Estate,Dubai,Posts about lead quality
Omar Siddiqui,General Manager,City Motors,https://www.linkedin.com/in/omar-siddiqui-example,Automotive,Karachi,`;

export default async function ImportPage({ searchParams }: { searchParams: Promise<{ msg?: string }> }) {
  const { msg } = await searchParams;
  return (
    <>
      <h1 className="h1">Import</h1>
      <Flash msg={msg} />
      <form action={importProspectsAction} className="card space-y-3">
        <h2 className="font-semibold">1 · Prospects CSV</h2>
        <p className="muted">Columns (any order, flexible names): name (or first/last name), title, company, LinkedIn URL, industry, city, notes. Segments are detected from industry/title/company and each prospect gets an A/B variant.</p>
        <input type="file" name="file" accept=".csv,text/csv" className="block text-sm" />
        <textarea name="csv" rows={6} className="input font-mono text-xs" placeholder={SAMPLE} />
        <Submit pendingText="Importing…">Import prospects</Submit>
      </form>
      <form action={importConnectionsAction} className="card space-y-3">
        <h2 className="font-semibold">2 · New connections (welcome flow)</h2>
        <p className="muted">
          Upload LinkedIn&apos;s <b>Connections.csv</b> (LinkedIn → Settings → Data privacy → Get a copy of your data → Connections), or paste names one per line (&quot;Name, Company&quot;).
          Prospects you sent requests to are moved to <i>Connected</i>; new connections from the last N days are added. Each gets a non-salesy welcome message task, then Day 3 and Day 7 follow-ups that stop when you mark them Replied.
        </p>
        <input type="file" name="connectionsFile" accept=".csv,text/csv" className="block text-sm" />
        <textarea name="connections" rows={5} className="input font-mono text-xs" placeholder={'Ayesha Khan, Prime Realty\nhttps://www.linkedin.com/in/someone'} />
        <div className="flex items-end gap-3">
          <div><label className="label">Treat connections from the last (days) as new</label><input name="sinceDays" type="number" min={1} defaultValue={14} className="input w-28" /></div>
          <Submit pendingText="Checking…">Detect new connections</Submit>
        </div>
      </form>
    </>
  );
}
