import { desc, inArray } from 'drizzle-orm';
import { db, schema } from '@/db';
import ReplyHelper from '@/components/ReplyHelper';

export default async function ReplyHelperPage({ searchParams }: { searchParams: Promise<{ p?: string }> }) {
  const { p } = await searchParams;
  const list = await db().select({ id: schema.prospects.id, name: schema.prospects.name, company: schema.prospects.company }).from(schema.prospects)
    .where(inArray(schema.prospects.stage, ['connected', 'messaged', 'replied', 'meeting', 'request_sent']))
    .orderBy(desc(schema.prospects.updatedAt)).limit(300);
  return (
    <>
      <h1 className="h1">Reply helper</h1>
      <p className="muted">Paste what a prospect wrote back. AI suggests your next message, flags buying signals and objections, and the prospect is marked Replied (which stops their follow-ups).</p>
      <ReplyHelper prospects={list.map((x) => ({ id: x.id, label: `${x.name}${x.company ? ' · ' + x.company : ''}` }))} initial={p ? Number(p) : null} />
    </>
  );
}
