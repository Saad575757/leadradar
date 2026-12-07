import { asc } from 'drizzle-orm';
import { db, schema } from '@/db';
import { saveSegmentAction } from '@/actions/outreach';
import Submit from '@/components/Submit';
import { Flash } from '@/components/ui';

export default async function Segments({ searchParams }: { searchParams: Promise<{ msg?: string }> }) {
  const { msg } = await searchParams;
  const segs = await db().select().from(schema.segments).orderBy(asc(schema.segments.id));
  const Form = ({ s }: { s?: (typeof segs)[number] }) => (
    <form action={saveSegmentAction} className="card space-y-2">
      <input type="hidden" name="id" value={s?.id ?? ''} />
      <div className="grid md:grid-cols-3 gap-2">
        <div><label className="label">Segment</label><input name="name" defaultValue={s?.name ?? ''} className="input" placeholder="e.g. Gyms" required /></div>
        <div className="md:col-span-2"><label className="label">Detection keywords (comma separated, matched in industry/title/company)</label><input name="keywords" defaultValue={s?.keywords.join(', ') ?? ''} className="input" /></div>
      </div>
      <div><label className="label">One-line offer (used in drafts, Day 7 follow-up)</label><input name="offer" defaultValue={s?.offer ?? ''} className="input" placeholder="Free 7-day WhatsApp AI agent trial for …" /></div>
      <div><label className="label">Service angle (why it matters to them)</label><input name="angle" defaultValue={s?.angle ?? ''} className="input" /></div>
      <Submit className="btn-ghost btn-sm">{s ? 'Save' : 'Add segment'}</Submit>
    </form>
  );
  return (
    <>
      <h1 className="h1">Offers per segment</h1>
      <p className="muted">AI uses each segment&apos;s offer and angle in connection notes, follow-ups and reply suggestions.</p>
      <Flash msg={msg} />
      {segs.map((s) => <Form key={s.id} s={s} />)}
      <h2 className="font-semibold pt-2">New segment</h2>
      <Form />
    </>
  );
}
