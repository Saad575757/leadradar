import { and, gte, sql } from 'drizzle-orm';
import { db, schema } from '@/db';
import { aiInfo, env } from '@/env';
import { startOfPktDay } from '@/lib/time';

export class NoKeyError extends Error { constructor() { super('OPENROUTER_API_KEY is not set'); } }
export class RateLimitError extends Error { constructor(public retryAfterMs: number, msg = 'AI rate limit reached') { super(msg); } }

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Usage measured from llm_calls, so the limits hold across parallel serverless invocations. */
export async function usage() {
  const now = Date.now();
  const [m] = await db().select({ n: sql<number>`count(*)::int` }).from(schema.llmCalls).where(gte(schema.llmCalls.at, new Date(now - 60_000)));
  // Provider quotas reset at UTC/Pacific midnight; counting from PKT midnight is stricter, which is fine.
  const [d] = await db().select({ n: sql<number>`count(*)::int` }).from(schema.llmCalls).where(and(gte(schema.llmCalls.at, startOfPktDay())));
  const ai = aiInfo();
  return { minute: m.n, day: d.n, rpm: ai.rpm, rpd: ai.rpd, provider: ai.provider, model: ai.model };
}

async function reserveSlot(purpose: string) {
  const u = await usage();
  if (u.day >= u.rpd) throw new RateLimitError(3600_000, `Daily AI budget used (${u.day}/${u.rpd})`);
  if (u.minute >= u.rpm) throw new RateLimitError(60_000, `Per-minute AI budget used (${u.minute}/${u.rpm})`);
  const [row] = await db().insert(schema.llmCalls).values({ purpose }).returning({ id: schema.llmCalls.id });
  return row.id;
}

type GenOpts = { system?: string; temperature?: number; maxRetries?: number };
type Attempt = { ok: true; text: string } | { ok: false; status: number; body: string; retryAfterMs: number };

const retryHint = (headers: Headers, body: string) => {
  const ra = Number(headers.get('retry-after')) * 1000;
  if (ra) return ra;
  const reset = Number(headers.get('x-ratelimit-reset'));
  if (reset > 1e12) return Math.max(0, reset - Date.now());
  return 0;
};

/** OpenRouter (OpenAI-compatible). `models` lets OpenRouter fall through to the backup model(s) when the main one is busy. */
async function callOpenRouter(prompt: string, o: GenOpts): Promise<Attempt> {
  const { OPENROUTER_API_KEY: key, APP_URL } = env();
  const ai = aiInfo();
  const r = await fetch('https://openrouter.ai/api/v1/chat/completions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}`, 'HTTP-Referer': APP_URL || 'https://leadradar.local', 'X-Title': 'LeadRadar' },
    body: JSON.stringify({
      model: ai.model,
      models: [ai.model, ...ai.fallbacks],
      messages: [...(o.system ? [{ role: 'system', content: o.system }] : []), { role: 'user', content: prompt + '\n\nRespond with a single JSON object only.' }],
      temperature: o.temperature ?? 0.4,
      response_format: { type: 'json_object' },
    }),
    signal: AbortSignal.timeout(60000),
  });
  const body = await r.text();
  if (!r.ok) return { ok: false, status: r.status, body, retryAfterMs: retryHint(r.headers, body) };
  const j = JSON.parse(body) as { choices?: { message?: { content?: string | null } }[]; error?: { code?: number; message?: string } };
  // OpenRouter can return 200 with an error object (e.g. upstream rate limit)
  if (j.error) return { ok: false, status: Number(j.error.code) || 502, body: JSON.stringify(j.error), retryAfterMs: 0 };
  const text = j.choices?.[0]?.message?.content ?? '';
  if (!text.trim()) throw new Error('Empty OpenRouter response');
  return { ok: true, text };
}

/**
 * One JSON-mode completion on the active provider. Retries 429/5xx with exponential backoff (+jitter),
 * honouring Retry-After hints; every attempt counts against the RPM/RPD budget.
 */
export async function aiJSON(prompt: string, purpose: string, opts: GenOpts = {}): Promise<string> {
  const ai = aiInfo();
  if (!ai.provider) throw new NoKeyError();
  const maxRetries = opts.maxRetries ?? 2;
  let lastErr: unknown;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    const callId = await reserveSlot(purpose);
    try {
      const res = await callOpenRouter(prompt, opts);
      if (res.ok) return res.text;
      await db().update(schema.llmCalls).set({ ok: false }).where(sql`${schema.llmCalls.id} = ${callId}`);
      const retryable = res.status === 429 || res.status >= 500;
      lastErr = res.status === 429 ? new RateLimitError(res.retryAfterMs || 60_000, `OpenRouter 429: ${res.body.slice(0, 200)}`)
        : new Error(`OpenRouter HTTP ${res.status}: ${res.body.slice(0, 300)}`);
      if (!retryable || attempt === maxRetries) break;
      await sleep(Math.min(res.retryAfterMs || 2000 * 2 ** attempt, 15000) + Math.random() * 500);
    } catch (e) {
      if (e instanceof RateLimitError) throw e;
      lastErr = e;
      if (attempt === maxRetries) break;
      await sleep(1500 * 2 ** attempt);
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error(String(lastErr));
}

/** Tolerant JSON extraction: strips ```json fences, <think> blocks and leading prose. */
export function extractJson(text: string): unknown {
  const cleaned = text.replace(/<think>[\s\S]*?<\/think>/gi, '').trim().replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '').trim();
  try { return JSON.parse(cleaned); } catch { /* fall through */ }
  const start = cleaned.search(/[[{]/);
  const end = Math.max(cleaned.lastIndexOf('}'), cleaned.lastIndexOf(']'));
  if (start >= 0 && end > start) return JSON.parse(cleaned.slice(start, end + 1));
  throw new Error('Model did not return JSON');
}
