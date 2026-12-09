'use server';
import { and, eq, isNull, ne } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { db, schema } from '@/db';
import { STAGES, type Stage } from '@/db/schema';
import { draftComments, draftConnection, draftMessage, replyHelper, type ReplyAdvice } from '@/ai/drafts';
import { RateLimitError } from '@/ai/llm';
import { logError } from '@/lib/log';
import { getSettings } from '@/lib/settings';
import { pktDate } from '@/lib/time';
import { draftContext, dueTasks, importConnections, importProspects, markRequestSent, markTaskSent, setPerson, setStage, skipTask } from '@/outreach/service';

const P = schema.prospects;
const back = (path: string, msg: string): never => redirect(`${path}${path.includes('?') ? '&' : '?'}msg=${encodeURIComponent(msg)}`);
const str = (f: FormData, k: string) => String(f.get(k) ?? '').trim();
const errMsg = (e: unknown) => (e instanceof RateLimitError ? `AI budget reached (${e.message}). Try again in a minute.` : 'Error: ' + (e as Error).message);
const refresh = () => { for (const p of ['/outreach/queue', '/outreach/tasks', '/outreach/pipeline', '/outreach/analytics', '/']) revalidatePath(p); };

async function formText(form: FormData, field = 'csv', file = 'file') {
  const f = form.get(file);
  if (f && typeof f === 'object' && 'text' in f && (f as File).size > 0) {
    if ((f as File).size > 5_000_000) throw new Error('File too large (max 5 MB)');
    return (f as File).text();
  }
  return str(form, field);
}

// ---------- import ----------
export async function importProspectsAction(form: FormData) {
  let r;
  try {
    const text = await formText(form);
    if (!text) back('/outreach/import', 'Error: paste CSV text or choose a file');
    r = await importProspects(text);
  } catch (e) { if ((e as { digest?: string })?.digest?.startsWith('NEXT_REDIRECT')) throw e; back('/outreach/import', errMsg(e)); }
  refresh();
  const parts = [`Imported ${r!.inserted} prospects`];
  if (r!.companiesOnly) parts.push(`${r!.companiesOnly} are companies without a person yet: add the person in the Queue`);
  if (r!.filled) parts.push(`${r!.filled} waiting companies got their person`);
  parts.push(`${r!.duplicates} duplicates skipped`);
  if (r!.skipped) parts.push(`${r!.skipped} rows had no name or company`);
  back('/outreach/import', parts.join(' · '));
}

export async function importConnectionsAction(form: FormData) {
  let r;
  try {
    const text = await formText(form, 'connections', 'connectionsFile');
    if (!text) back('/outreach/import', 'Error: paste names or choose Connections.csv');
    r = await importConnections(text, Math.max(1, Number(form.get('sinceDays')) || 14));
  } catch (e) { if ((e as { digest?: string })?.digest?.startsWith('NEXT_REDIRECT')) throw e; back('/outreach/import', errMsg(e)); }
  refresh();
  back('/outreach/import', `${r!.total} connections read · ${r!.newlyConnected} prospects accepted your request · ${r!.newProspects} new connections added · welcome messages are in Messages`);
}

// ---------- queue ----------
async function draftOne(id: number) {
  const p = await db().query.prospects.findFirst({ where: eq(P.id, id) });
  if (!p) return null;
  if (!p.name.trim()) throw new Error('Add the person first (name + LinkedIn profile)');
  const d = await draftConnection(await draftContext(p));
  await db().update(P).set({ connectionNote: d.note, angle: d.angle, updatedAt: new Date() }).where(eq(P.id, id));
  return d;
}

export async function draftProspectAction(id: number, path = '/outreach/queue') {
  try { await draftOne(id); } catch (e) { await logError('draft:connection', e, { id }); back(path, errMsg(e)); }
  revalidatePath(path);
}

export async function draftMissingAction() {
  const items = await db().select({ id: P.id }).from(P).where(and(eq(P.queuedOn, pktDate()), eq(P.stage, 'not_contacted'), isNull(P.connectionNote), ne(P.name, '')));
  let done = 0;
  for (const { id } of items) {
    try { await draftOne(id); done++; } catch (e) {
      revalidatePath('/outreach/queue');
      back('/outreach/queue', `Drafted ${done}/${items.length}. ${errMsg(e)}`);
    }
  }
  revalidatePath('/outreach/queue');
  back('/outreach/queue', `Drafted ${done} connection notes`);
}

export async function commentsAction(form: FormData) {
  const id = Number(form.get('id'));
  const post = str(form, 'post');
  const path = str(form, 'path') || '/outreach/queue';
  if (!post) back(path, 'Error: paste the post text first');
  try {
    const p = await db().query.prospects.findFirst({ where: eq(P.id, id) });
    if (!p) return;
    const comments = await draftComments(await draftContext(p), post);
    await db().update(P).set({ recentPost: post, commentOptions: comments, updatedAt: new Date() }).where(eq(P.id, id));
  } catch (e) { await logError('draft:comments', e, { id }); back(path, errMsg(e)); }
  revalidatePath(path);
}

export async function saveNoteAction(form: FormData) {
  const id = Number(form.get('id'));
  await db().update(P).set({ connectionNote: str(form, 'note').slice(0, 300), updatedAt: new Date() }).where(eq(P.id, id));
  revalidatePath(str(form, 'path') || '/outreach/queue');
}

export async function markSentAction(id: number) {
  const r = await markRequestSent(id);
  refresh();
  if (!r.ok) back('/outreach/queue', 'Error: ' + r.error);
}

export async function notAFitAction(id: number) {
  await setStage(id, 'lost');
  refresh();
}

// ---------- stages ----------
export async function setStageAction(form: FormData) {
  const id = Number(form.get('id'));
  const stage = str(form, 'stage') as Stage;
  if (!STAGES.includes(stage)) return;
  await setStage(id, stage);
  refresh(); revalidatePath(`/outreach/p/${id}`);
}

export async function repliedAction(id: number) {
  await setStage(id, 'replied');
  refresh(); revalidatePath(`/outreach/p/${id}`);
}

export async function saveProspectAction(form: FormData) {
  const id = Number(form.get('id'));
  await db().update(P).set({
    notes: str(form, 'notes'), title: str(form, 'title'), company: str(form, 'company'), industry: str(form, 'industry'), city: str(form, 'city'),
    segmentId: Number(form.get('segmentId')) || null, updatedAt: new Date(),
  }).where(eq(P.id, id));
  revalidatePath(`/outreach/p/${id}`);
  back(`/outreach/p/${id}`, 'Saved');
}

export async function deleteProspectAction(id: number) {
  await db().delete(P).where(eq(P.id, id));
  refresh();
  redirect('/outreach/pipeline');
}

// ---------- messages ----------
async function draftTask(taskId: number) {
  const t = await db().query.outreachTasks.findFirst({ where: eq(schema.outreachTasks.id, taskId) });
  if (!t) return;
  const p = await db().query.prospects.findFirst({ where: eq(P.id, t.prospectId) });
  if (!p) return;
  const body = await draftMessage(await draftContext(p), t.kind);
  await db().update(schema.outreachTasks).set({ body }).where(eq(schema.outreachTasks.id, taskId));
}

export async function draftTaskAction(taskId: number) {
  try { await draftTask(taskId); } catch (e) { await logError('draft:message', e, { taskId }); back('/outreach/tasks', errMsg(e)); }
  revalidatePath('/outreach/tasks');
}

export async function draftDueTasksAction() {
  const due = (await dueTasks(0)).filter((r) => !r.task.body);
  let done = 0;
  for (const r of due) {
    try { await draftTask(r.task.id); done++; } catch (e) { revalidatePath('/outreach/tasks'); back('/outreach/tasks', `Drafted ${done}/${due.length}. ${errMsg(e)}`); }
  }
  revalidatePath('/outreach/tasks');
  back('/outreach/tasks', `Drafted ${done} messages`);
}

export async function taskSentAction(form: FormData) {
  await markTaskSent(Number(form.get('taskId')), str(form, 'body') || undefined);
  refresh();
}

export async function skipTaskAction(taskId: number) {
  await skipTask(taskId);
  refresh();
}

// ---------- Module 3 ----------
export async function saveSegmentAction(form: FormData) {
  const id = Number(form.get('id'));
  const data = {
    name: str(form, 'name'), offer: str(form, 'offer'), angle: str(form, 'angle'),
    keywords: str(form, 'keywords').split(',').map((k) => k.trim().toLowerCase()).filter(Boolean),
  };
  if (!data.name) back('/segments', 'Error: name is required');
  if (id) await db().update(schema.segments).set(data).where(eq(schema.segments.id, id));
  else await db().insert(schema.segments).values({ ...data, key: data.name.toLowerCase().replace(/[^a-z0-9]+/g, '_') + '_' + Date.now().toString(36) });
  revalidatePath('/segments');
  back('/segments', `Saved "${data.name}"`);
}

export async function replyHelperAction(reply: string, prospectId: number | null): Promise<{ ok: true; advice: ReplyAdvice } | { ok: false; error: string }> {
  if (!reply.trim()) return { ok: false, error: 'Paste their reply first' };
  try {
    const p = prospectId ? await db().query.prospects.findFirst({ where: eq(P.id, prospectId) }) : null;
    const advice = await replyHelper(reply, p ? await draftContext(p) : null, (await getSettings()).agencyProfile);
    if (p && !['replied', 'meeting', 'won', 'lost'].includes(p.stage)) { await setStage(p.id, 'replied'); refresh(); }
    return { ok: true, advice };
  } catch (e) {
    await logError('reply-helper', e);
    return { ok: false, error: errMsg(e) };
  }
}

export async function applyStageAction(prospectId: number, stage: Stage) {
  if (!STAGES.includes(stage)) return;
  await setStage(prospectId, stage);
  refresh();
}

// ---------- focus mode (client-called, no redirects) ----------
type Quick = { ok: true; note?: string; angle?: string } | { ok: false; error: string };

export async function quickDraftAction(id: number): Promise<Quick> {
  try {
    const d = await draftOne(id);
    return d ? { ok: true, note: d.note, angle: d.angle } : { ok: false, error: 'Prospect not found' };
  } catch (e) { await logError('draft:connection', e, { id }); return { ok: false, error: errMsg(e) }; }
}

export async function quickSentAction(id: number, note: string): Promise<Quick> {
  if (note.trim()) await db().update(P).set({ connectionNote: note.trim().slice(0, 300), updatedAt: new Date() }).where(eq(P.id, id));
  const r = await markRequestSent(id);
  refresh();
  return r.ok ? { ok: true } : { ok: false, error: r.error ?? 'Could not mark as sent' };
}

export async function quickNotAFitAction(id: number): Promise<Quick> {
  await setStage(id, 'lost');
  refresh();
  return { ok: true };
}

/** Queue list view: add the person to a company-only prospect, then draft their note. */
export async function setPersonAction(form: FormData) {
  const id = Number(form.get('id'));
  const r = await setPerson(id, str(form, 'name'), str(form, 'url'));
  if (!r.ok) back('/outreach/queue', 'Error: ' + r.error);
  let msg = 'Person saved and note drafted';
  try { await draftOne(id); } catch (e) { msg = 'Person saved. Note not drafted: ' + errMsg(e); }
  refresh();
  back('/outreach/queue', msg);
}

/** Focus mode: same as setPersonAction, returns the drafted note instead of redirecting. */
export async function quickSetPersonAction(id: number, name: string, url: string): Promise<Quick & { name?: string; url?: string | null }> {
  const r = await setPerson(id, name, url);
  if (!r.ok) return r;
  const p = await db().query.prospects.findFirst({ where: eq(P.id, id) });
  refresh();
  try {
    const d = await draftOne(id);
    return { ok: true, note: d?.note ?? '', angle: d?.angle, name: p?.name, url: p?.linkedinUrl };
  } catch (e) { return { ok: true, note: '', name: p?.name, url: p?.linkedinUrl }; }
}
