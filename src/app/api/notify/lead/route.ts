import { eq } from 'drizzle-orm';
import { NextResponse } from 'next/server';
import { db, schema } from '@/db';
import { LEAD_STATUSES, type LeadStatus } from '@/db/schema';
import { env } from '@/env';
import { actionSig, safeEqual } from '@/lib/auth';

export const dynamic = 'force-dynamic';

/** One-tap status change from an ntfy button (POST) or an email link (GET). Authorised by an HMAC signature. */
async function handle(req: Request) {
  const u = new URL(req.url);
  const id = Number(u.searchParams.get('id'));
  const status = u.searchParams.get('s') as LeadStatus;
  const sig = u.searchParams.get('sig') ?? '';
  const valid = Number.isInteger(id) && LEAD_STATUSES.includes(status) && safeEqual(sig, await actionSig(id, status, env().SESSION_SECRET));
  if (!valid) return new NextResponse('Invalid link', { status: 403 });
  const [lead] = await db().update(schema.leads).set({ status, updatedAt: new Date() }).where(eq(schema.leads.id, id)).returning({ title: schema.leads.title });
  if (req.method === 'POST') return NextResponse.json({ ok: !!lead, status });
  const body = lead ? `Marked <b>${status}</b> ✓<br><small>${lead.title.replace(/</g, '&lt;')}</small>` : 'Lead not found';
  return new NextResponse(`<!doctype html><meta name=viewport content="width=device-width"><body style="font-family:Arial;padding:24px">${body}<p><a href="/leads/${id}">Open in LeadRadar</a></p>`, { headers: { 'Content-Type': 'text/html; charset=utf-8' } });
}
export { handle as GET, handle as POST };
