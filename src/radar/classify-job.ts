import { and, asc, desc, eq, inArray, isNull, lte, or, sql } from 'drizzle-orm';
import { db, schema } from '@/db';
import type { Lead } from '@/db/schema';
import { CLASSIFY_SYSTEM, classifyUserPrompt, parseClassifications, type Classification } from '@/ai/classify';
import { aiJSON, NoKeyError, RateLimitError } from '@/ai/llm';
import { aiInfo } from '@/env';
import { logError } from '@/lib/log';
import { getSettings } from '@/lib/settings';
import { truncate } from '@/lib/text';
import { heuristicClassify } from './heuristic';

const MAX_AI_ATTEMPTS = 4;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function save(c: Classification, by: 'ai' | 'heuristic') {
  await db().update(schema.leads).set({
    aiState: 'done', classifiedBy: by, isLead: c.is_lead, serviceType: c.service_type, budgetHint: c.budget_hint, urgency: c.urgency,
    region: c.region, score: c.score, reason: c.reason, suggestedReply: c.suggested_reply, aiError: null, nextAttemptAt: null, updatedAt: new Date(),
  }).where(eq(schema.leads.id, c.id));
}

async function deferOrFallback(lead: Lead, error: string, delayMs?: number) {
  const attempts = lead.aiAttempts + 1;
  if (attempts >= MAX_AI_ATTEMPTS) {
    // Never lose a lead because the AI is down: classify by keywords instead.
    await save(heuristicClassify(lead.id, lead.title, lead.body), 'heuristic');
    await db().update(schema.leads).set({ aiAttempts: attempts, aiError: error.slice(0, 500) }).where(eq(schema.leads.id, lead.id));
    return;
  }
  const backoff = delayMs ?? 2 ** attempts * 60_000; // 2m, 4m, 8m…
  await db().update(schema.leads).set({ aiAttempts: attempts, aiError: error.slice(0, 500), nextAttemptAt: new Date(Date.now() + backoff) }).where(eq(schema.leads.id, lead.id));
}

export type ClassifyStats = { picked: number; ai: number; heuristic: number; deferred: number; calls: number; stoppedBy?: string };

/** Drain the AI queue in batches, within the free-tier budget. Idempotent: only touches ai_state='pending'. */
export async function classifyPending(): Promise<ClassifyStats> {
  const s = await getSettings();
  const limit = s.batchSize * s.maxBatchesPerRun;
  const pending = await db().select().from(schema.leads)
    .where(and(eq(schema.leads.aiState, 'pending'), or(isNull(schema.leads.nextAttemptAt), lte(schema.leads.nextAttemptAt, new Date()))))
    .orderBy(desc(schema.leads.prefilterScore), asc(schema.leads.createdAt)).limit(limit);
  const stats: ClassifyStats = { picked: pending.length, ai: 0, heuristic: 0, deferred: 0, calls: 0 };
  const ai = aiInfo();
  const useAI = ai.provider !== null;
  const pace = Math.ceil(60_000 / ai.rpm);

  for (let i = 0; i < pending.length; i += s.batchSize) {
    const batch = pending.slice(i, i + s.batchSize);
    if (!useAI) {
      for (const l of batch) { await save(heuristicClassify(l.id, l.title, l.body), 'heuristic'); stats.heuristic++; }
      continue;
    }
    try {
      if (stats.calls > 0) await sleep(pace);
      stats.calls++;
      const raw = await aiJSON(classifyUserPrompt(batch.map((l) => ({
        id: l.id, source: l.sourceName, title: l.title, text: truncate(l.body, 1500), posted: l.postedAt?.toISOString() ?? null,
      }))), 'classify', { system: CLASSIFY_SYSTEM(s.agencyProfile, s.pastProjects), temperature: 0.3 });
      const results = parseClassifications(raw, batch.map((l) => l.id));
      for (const c of results) { await save(c, 'ai'); stats.ai++; }
      const missing = batch.filter((l) => !results.some((c) => c.id === l.id));
      for (const l of missing) { await deferOrFallback(l, 'missing from model output'); stats.deferred++; }
    } catch (e) {
      if (e instanceof RateLimitError) {
        // Out of budget: leave the rest queued for the next run, don't burn attempts.
        const rest = pending.slice(i).map((l) => l.id);
        await db().update(schema.leads).set({ nextAttemptAt: new Date(Date.now() + Math.min(e.retryAfterMs, 30 * 60_000)) }).where(inArray(schema.leads.id, rest));
        stats.deferred += rest.length; stats.stoppedBy = e.message;
        break;
      }
      if (e instanceof NoKeyError) continue;
      await logError('classify', e, { ids: batch.map((l) => l.id) });
      for (const l of batch) { await deferOrFallback(l, String((e as Error).message)); stats.deferred++; }
    }
  }
  return stats;
}

/** Leads that should still be pending in the queue (for the dashboard). */
export const queueSize = async () =>
  (await db().select({ n: sql<number>`count(*)::int` }).from(schema.leads).where(eq(schema.leads.aiState, 'pending')))[0].n;
