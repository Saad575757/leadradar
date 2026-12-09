import { and, eq, gte } from 'drizzle-orm';
import { db, schema } from '@/db';
import { runJob } from '@/lib/jobs';
import { startOfPktDay } from '@/lib/time';
import { classifyPending } from './classify-job';
import { sendDigest } from './digest';
import { fetchSources } from './fetch';
import { notifyHotLeads } from './notify';

export const runRadar = () => runJob('radar', async () => {
  const fetched = await fetchSources();
  const classified = await classifyPending();
  const notified = await notifyHotLeads();
  return { fetched, classified, notified };
});

/**
 * The scheduled digest can be triggered from both the PC and GitHub Actions; only the first one
 * of the PKT day sends. `force` (the dashboard button) always sends.
 */
export async function runDigest({ force = false } = {}) {
  if (!force) {
    const done = await db().select({ id: schema.jobRuns.id }).from(schema.jobRuns)
      .where(and(eq(schema.jobRuns.job, 'digest'), eq(schema.jobRuns.ok, true), gte(schema.jobRuns.startedAt, startOfPktDay()))).limit(1);
    if (done.length) return { ok: true, skipped: true, reason: 'digest already sent today' } as const;
  }
  return runJob('digest', async () => ({ ...(await sendDigest()) }));
}
