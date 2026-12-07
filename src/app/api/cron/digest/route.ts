import { NextResponse } from 'next/server';
import { env } from '@/env';
import { isCronAuthorized } from '@/lib/auth';
import { runDigest } from '@/radar/run';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

// Vercel Cron calls this with GET + `Authorization: Bearer $CRON_SECRET` at 04:00 UTC (= 09:00 PKT).
async function handler(req: Request) {
  if (!isCronAuthorized(req.headers, env().CRON_SECRET)) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  const result = await runDigest();
  return NextResponse.json(result, { status: result.ok || ('skipped' in result && result.skipped) ? 200 : 500 });
}
export { handler as GET, handler as POST };
