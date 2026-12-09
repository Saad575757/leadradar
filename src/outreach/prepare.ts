import { eq } from 'drizzle-orm';
import { db, schema } from '@/db';
import { draftConnection, templateConnection } from '@/ai/drafts';
import { RateLimitError, usage } from '@/ai/llm';
import { logError } from '@/lib/log';
import { draftContext, todayQueue } from './service';

/** AI calls kept back for the radar's lead classification. */
export const RADAR_RESERVE = 15;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Builds today's queue and drafts every missing connection note, so the morning is send-only.
 * Uses AI while the daily budget leaves RADAR_RESERVE calls for the radar, otherwise the template.
 * Nothing is sent to LinkedIn here.
 */
export async function prepareQueue() {
  const q = await todayQueue();
  const todo = q.items.filter((p) => !p.connectionNote && p.name.trim());
  const needPerson = q.items.filter((p) => !p.name.trim()).length;
  let ai = 0, template = 0, failed = 0;
  for (const p of todo) {
    const ctx = await draftContext(p);
    let d: { note: string; angle: string; by?: 'ai' | 'template' } | null = null;
    const u = await usage();
    if (u.day + RADAR_RESERVE < u.rpd) {
      for (let attempt = 0; attempt < 3 && !d; attempt++) {
        try { d = await draftConnection(ctx); }
        catch (e) {
          if (e instanceof RateLimitError && e.retryAfterMs <= 60_000) { await sleep(e.retryAfterMs + 1000); continue; }
          await logError('prepare:draft', e, { id: p.id });
          break;
        }
      }
    }
    if (!d) d = templateConnection(ctx);
    if (d.by === 'ai') ai++; else template++;
    try {
      await db().update(schema.prospects).set({ connectionNote: d.note, angle: d.angle, updatedAt: new Date() }).where(eq(schema.prospects.id, p.id));
    } catch (e) { failed++; await logError('prepare:save', e, { id: p.id }); }
  }
  return { queued: q.items.length, sentToday: q.sent, cap: q.cap, drafted: { ai, template, failed }, ready: q.items.length - needPerson - failed, needPerson };
}
