import { and, eq, gte, isNull, sql } from 'drizzle-orm';
import { db, schema } from '@/db';
import { hasEmail, hasNtfy } from '@/env';
import { logError } from '@/lib/log';
import { getSettings } from '@/lib/settings';
import { sendEmail } from '@/notify/email';
import { leadEmail, leadPush } from '@/notify/format';
import { publishNtfy } from '@/notify/ntfy';

/**
 * Instant alert for every lead at/above the threshold: ntfy push (or email if ntfy isn't configured).
 * Each lead is "claimed" with an atomic update (notified_at is null -> now) before sending,
 * so two overlapping runs never double-notify; on failure the claim is released for the next run.
 */
export async function notifyHotLeads(): Promise<{ sent: number; failed: number; channel: string }> {
  const channel = hasNtfy() ? 'ntfy' : hasEmail() ? 'email' : 'none';
  if (channel === 'none') return { sent: 0, failed: 0, channel };
  const { scoreThreshold } = await getSettings();
  const hot = await db().select().from(schema.leads).where(and(
    eq(schema.leads.isLead, true), gte(schema.leads.score, scoreThreshold), isNull(schema.leads.notifiedAt), eq(schema.leads.status, 'new'),
    gte(schema.leads.createdAt, sql`now() - interval '3 days'`),
  )).limit(15);
  let sent = 0, failed = 0;
  for (const lead of hot) {
    const claimed = await db().update(schema.leads).set({ notifiedAt: new Date() })
      .where(and(eq(schema.leads.id, lead.id), isNull(schema.leads.notifiedAt))).returning({ id: schema.leads.id });
    if (!claimed.length) continue;
    try {
      if (channel === 'ntfy') await publishNtfy(await leadPush(lead));
      else { const m = await leadEmail(lead); await sendEmail(m.subject, m.html, m.text); }
      sent++;
      await new Promise((r) => setTimeout(r, 500));
    } catch (e) {
      failed++;
      await db().update(schema.leads).set({ notifiedAt: null }).where(eq(schema.leads.id, lead.id));
      await logError('notify:' + channel, e, { leadId: lead.id });
    }
  }
  return { sent, failed, channel };
}
