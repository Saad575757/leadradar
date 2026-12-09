import { z } from 'zod';
import { sql, eq } from 'drizzle-orm';
import { db, schema } from '@/db';

export const HARD_MAX_CONNECTS = 30;

export const settingsSchema = z.object({
  scoreThreshold: z.coerce.number().int().min(0).max(100).default(70),
  maxAgeHours: z.coerce.number().int().min(1).max(24 * 14).default(72),
  batchSize: z.coerce.number().int().min(1).max(15).default(8),
  maxBatchesPerRun: z.coerce.number().int().min(1).max(10).default(3),
  dailyConnectCap: z.coerce.number().int().min(1).max(HARD_MAX_CONNECTS).default(22),
  digestEnabled: z.coerce.boolean().default(true),
  agencyProfile: z.string().default(
    'GoSoft Labs: a Karachi-based software and AI agency serving Pakistan, UAE, KSA and clients worldwide. Services: (1) AI agents & automation: AI WhatsApp sales agents, AI customer support agents, AI lead generation & qualification agents, AI voice calling agents, AI appointment & enquiry agents, AI document processing, automated customer follow-ups; (2) industry AI solutions: real estate lead assistants, automotive sales assistants with test-drive booking, logistics shipment-support assistants, clinic appointment assistants, education enquiry & application assistants; (3) business process automation: sales workflows, CRM, invoice & accounting, email and WhatsApp automation, API integrations, repetitive task automation; (4) websites & e-commerce: business and corporate websites, e-commerce and Shopify stores, custom web apps, landing pages; (5) custom software & SaaS: business management systems, SaaS platforms, admin dashboards, CRM and ERP, backend and databases; (6) mobile apps: Android, iOS, cross-platform business apps.',
  ),
  pastProjects: z.array(z.string()).default([
    'WhatsApp AI agent that qualifies leads and books property viewings for a real estate agency',
    'Lead CRM with WhatsApp follow-ups for a car dealership',
    'Appointment booking app with reminders for a clinic',
    'E-commerce store with order and COD-confirmation automation',
    'Custom ERP / CRM dashboard for an SME',
    'Cross-platform mobile app (Flutter / React Native) for a startup MVP',
    'AI automation that turns inbound emails into structured quotations',
  ]),
});
export type AppSettings = z.infer<typeof settingsSchema>;

export async function getSettings(): Promise<AppSettings> {
  const row = await db().query.settings.findFirst({ where: eq(schema.settings.key, 'app') });
  return settingsSchema.parse(row?.value ?? {});
}

export async function saveSettings(patch: Partial<AppSettings>): Promise<AppSettings> {
  const next = settingsSchema.parse({ ...(await getSettings()), ...patch });
  await db().insert(schema.settings).values({ key: 'app', value: next })
    .onConflictDoUpdate({ target: schema.settings.key, set: { value: next, updatedAt: sql`now()` } });
  return next;
}

/**
 * Cross-invocation lock (serverless-safe): a settings row that can be taken only if absent or stale.
 * Returns a release function, or null if another run holds the lock.
 */
export async function tryLock(name: string, staleMinutes = 5): Promise<null | (() => Promise<void>)> {
  const key = 'lock:' + name;
  const rows = await db().execute(sql`
    insert into leadradar.settings (key, value, updated_at) values (${key}, '{}'::jsonb, now())
    on conflict (key) do update set updated_at = now()
      where leadradar.settings.updated_at < now() - make_interval(mins => ${staleMinutes})
    returning key`);
  if (!rows.rows.length) return null;
  return async () => { await db().delete(schema.settings).where(eq(schema.settings.key, key)); };
}
