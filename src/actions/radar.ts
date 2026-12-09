'use server';
import { eq } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { db, schema } from '@/db';
import { LEAD_STATUSES, type LeadStatus, type SourceConfig, type SourceKind } from '@/db/schema';
import { getSettings, saveSettings } from '@/lib/settings';
import { runJob } from '@/lib/jobs';
import { classifyPending } from '@/radar/classify-job';
import { fetchSources } from '@/radar/fetch';
import { notifyHotLeads } from '@/radar/notify';
import { runDigest, runRadar } from '@/radar/run';
import { ADAPTERS } from '@/radar/sources';
import { hasEmail, hasNtfy } from '@/env';
import { sendEmail } from '@/notify/email';
import { appUrl } from '@/notify/format';
import { publishNtfy } from '@/notify/ntfy';

const back = (path: string, msg: string): never => redirect(`${path}${path.includes('?') ? '&' : '?'}msg=${encodeURIComponent(msg)}`);
const str = (f: FormData, k: string) => String(f.get(k) ?? '').trim();

// ---------- leads ----------
export async function setLeadStatus(id: number, status: LeadStatus) {
  if (!LEAD_STATUSES.includes(status)) return;
  await db().update(schema.leads).set({ status, updatedAt: new Date() }).where(eq(schema.leads.id, id));
  revalidatePath('/leads'); revalidatePath(`/leads/${id}`); revalidatePath('/');
}

export async function saveLead(form: FormData) {
  const id = Number(form.get('id'));
  const status = str(form, 'status') as LeadStatus;
  const follow = str(form, 'followUpAt');
  await db().update(schema.leads).set({
    notes: str(form, 'notes') || null,
    followUpAt: follow ? new Date(follow + 'T09:00:00+05:00') : null,
    ...(LEAD_STATUSES.includes(status) ? { status } : {}),
    updatedAt: new Date(),
  }).where(eq(schema.leads.id, id));
  revalidatePath('/leads');
  back(`/leads/${id}`, 'Saved');
}

export async function reclassifyLead(id: number) {
  await db().update(schema.leads).set({ aiState: 'pending', aiAttempts: 0, nextAttemptAt: null, aiError: null }).where(eq(schema.leads.id, id));
  const r = await runJob('classify-one', async () => ({ ...(await classifyPending()) }));
  back(`/leads/${id}`, r.ok ? 'Re-classified' : 'Error: ' + ('error' in r ? r.error : 'busy, try again'));
}

// ---------- sources ----------
export async function addSource(form: FormData) {
  const kind = str(form, 'kind') as SourceKind;
  const adapter = ADAPTERS[kind];
  if (!adapter) back('/sources', 'Error: unknown source type');
  const value = str(form, 'value');
  const query = str(form, 'query');
  const config: SourceConfig =
    kind === 'rss' ? { url: value }
    : kind === 'reddit' ? { ...(value ? { subreddit: value.replace(/^\/?r\//i, '') } : {}), ...(query ? { query } : {}) }
    : value === 'freelancer-thread' ? { thread: 'freelancer' } : { query: value || query };
  const err = adapter.validate(config);
  if (err) back('/sources', 'Error: ' + err);
  const name = str(form, 'name') || (kind === 'rss' ? new URL(config.url!).hostname : kind === 'reddit' ? `Reddit ${config.subreddit ? 'r/' + config.subreddit : ''} ${config.query ? `"${config.query}"` : ''}`.trim() : `HN "${config.query ?? 'freelancer thread'}"`);
  const [src] = await db().insert(schema.sources).values({ kind, name, config }).returning();
  // test it immediately so a broken feed is visible right away
  const stats = await fetchSources(src.id);
  revalidatePath('/sources');
  back('/sources', stats.errors ? `Added "${name}" but the first fetch failed (see error on the source)` : `Added "${name}": ${stats.fetched} items fetched, ${stats.queued} queued for AI`);
}

export async function toggleSource(id: number, enabled: boolean) {
  await db().update(schema.sources).set({ enabled }).where(eq(schema.sources.id, id));
  revalidatePath('/sources');
}

export async function deleteSource(id: number) {
  await db().delete(schema.sources).where(eq(schema.sources.id, id));
  revalidatePath('/sources');
}

export async function testSource(id: number) {
  const stats = await fetchSources(id);
  revalidatePath('/sources');
  back('/sources', stats.errors ? 'Error: fetch failed (see the source row)' : `Fetched ${stats.fetched} (${stats.fresh} recent), ${stats.inserted} new, ${stats.queued} queued for AI`);
}

// ---------- jobs ----------
export async function runRadarNow() {
  const r = await runRadar();
  revalidatePath('/');
  if (!r.ok) back('/', 'skipped' in r && r.skipped ? 'A radar run is already in progress' : 'Error: ' + ('error' in r ? r.error : ''));
  const s = r.stats as unknown as { fetched: { inserted: number; queued: number }; classified: { ai: number; heuristic: number; deferred: number }; notified: { sent: number } };
  back('/', `Radar done: ${s.fetched.inserted} new posts, ${s.fetched.queued} passed keywords, ${s.classified.ai + s.classified.heuristic} classified${s.classified.deferred ? `, ${s.classified.deferred} waiting for AI budget` : ''}, ${s.notified.sent} alerts sent`);
}

export async function classifyNow() {
  const r = await runJob('classify-manual', async () => ({ classified: await classifyPending(), notified: await notifyHotLeads() }));
  revalidatePath('/');
  back('/', r.ok ? 'Classification run finished' : 'Error: ' + ('error' in r ? r.error : 'busy'));
}

export async function sendDigestNow() {
  const r = await runDigest({ force: true });
  const st = r.ok && 'stats' in r ? (r.stats as { sent: boolean; via: string }) : null;
  back('/settings', st ? (st.sent ? `Digest sent by ${st.via}` : 'Digest is disabled or no email/ntfy is configured') : 'Error: ' + ('error' in r ? r.error : 'busy'));
}

// ---------- settings ----------
export async function saveSettingsAction(form: FormData) {
  await saveSettings({
    scoreThreshold: Number(form.get('scoreThreshold')),
    maxAgeHours: Number(form.get('maxAgeHours')),
    batchSize: Number(form.get('batchSize')),
    maxBatchesPerRun: Number(form.get('maxBatchesPerRun')),
    dailyConnectCap: Number(form.get('dailyConnectCap')),
    digestEnabled: form.get('digestEnabled') === 'on',
    agencyProfile: str(form, 'agencyProfile'),
    pastProjects: str(form, 'pastProjects').split('\n').map((s) => s.trim()).filter(Boolean),
  });
  revalidatePath('/settings');
  back('/settings', 'Settings saved');
}

export async function testNotifications() {
  const done: string[] = [];
  try {
    if (hasNtfy()) {
      await publishNtfy({ title: 'LeadRadar is connected ✅', message: 'Hot leads will arrive here with Contacted / Skip buttons.', tags: ['white_check_mark'], priority: 3 });
      done.push('ntfy push');
    }
    if (hasEmail()) {
      await sendEmail('LeadRadar is connected ✅', `<p>Your daily digest will arrive here at 09:00 PKT.</p><p>${appUrl() ? `<a href="${appUrl()}">Open LeadRadar</a>` : ''}</p>`, 'Your daily digest will arrive here at 09:00 PKT.');
      done.push('email');
    }
  } catch (e) { back('/settings', 'Error: ' + (e as Error).message); }
  back('/settings', done.length ? `Test sent: ${done.join(' + ')}` : 'Error: set NTFY_TOPIC and/or SMTP settings first');
}

export const currentSettings = async () => getSettings();

export async function clearErrors() {
  await db().delete(schema.errorLogs);
  revalidatePath('/');
  back('/', 'Errors cleared');
}
