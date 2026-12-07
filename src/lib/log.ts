import { db, schema } from '@/db';

/** Console + error_logs table. Never throws (logging must not break a job). */
export async function logError(scope: string, err: unknown, context?: Record<string, unknown>) {
  const message = err instanceof Error ? err.message : String(err);
  console.error(`[${scope}]`, message, context ?? '');
  try {
    await db().insert(schema.errorLogs).values({ scope, message: message.slice(0, 2000), context: context ?? null });
  } catch (e) {
    console.error('[log] could not persist error', e);
  }
}
