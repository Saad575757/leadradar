import { eq } from 'drizzle-orm';
import { db, schema } from '@/db';
import { logError } from './log';
import { tryLock } from './settings';

/** Runs a job once at a time, records it in job_runs, never throws. */
export async function runJob<T extends Record<string, unknown>>(name: string, fn: () => Promise<T>) {
  const release = await tryLock(name);
  if (!release) return { ok: false, skipped: true, reason: 'another run is in progress' } as const;
  const [run] = await db().insert(schema.jobRuns).values({ job: name }).returning({ id: schema.jobRuns.id });
  try {
    const stats = await fn();
    await db().update(schema.jobRuns).set({ finishedAt: new Date(), ok: true, stats }).where(eq(schema.jobRuns.id, run.id));
    return { ok: true, stats } as const;
  } catch (e) {
    await logError('job:' + name, e);
    await db().update(schema.jobRuns).set({ finishedAt: new Date(), ok: false, error: String((e as Error)?.message ?? e) }).where(eq(schema.jobRuns.id, run.id));
    return { ok: false, error: String((e as Error)?.message ?? e) } as const;
  } finally {
    await release();
  }
}
