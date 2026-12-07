import { z } from 'zod';

const opt = z.string().optional().default('');
const schema = z.object({
  DATABASE_URL: z.string().min(1, 'DATABASE_URL is required'),
  ADMIN_PASSWORD: z.string().min(6, 'ADMIN_PASSWORD must be at least 6 chars'),
  SESSION_SECRET: z.string().min(16, 'SESSION_SECRET must be at least 16 chars'),
  CRON_SECRET: z.string().min(16, 'CRON_SECRET must be at least 16 chars'),
  // AI via OpenRouter (free ":free" models). Without a key the app falls back to keywords + templates.
  OPENROUTER_API_KEY: opt,
  OPENROUTER_MODEL: z.string().default('google/gemma-4-31b-it:free'),
  OPENROUTER_FALLBACK_MODELS: z.string().default('nvidia/nemotron-3.5-super-vl:free'),
  // Request budget, kept under OpenRouter's free limits (~20/min, 50/day without credits)
  AI_RPM: z.coerce.number().int().min(1).default(15),
  AI_RPD: z.coerce.number().int().min(1).default(45),
  // Hot-lead push notifications via ntfy (free app). The topic name acts as the password: long + random.
  NTFY_SERVER: z.string().url().default('https://ntfy.sh'),
  NTFY_TOPIC: opt,
  NTFY_TOKEN: opt,
  // Email (daily digest; also hot leads when ntfy isn't set)
  SMTP_HOST: opt,
  SMTP_PORT: z.coerce.number().int().default(465),
  SMTP_USER: opt,
  SMTP_PASS: opt,
  SMTP_FROM: opt,
  ALERT_EMAIL_TO: opt,
  APP_URL: opt,
  REDDIT_CLIENT_ID: opt,
  REDDIT_CLIENT_SECRET: opt,
  REDDIT_USER_AGENT: z.string().default('web:leadradar:1.0 (by GoSoft Labs)'),
});

export type Env = z.infer<typeof schema>;
let cached: Env | null = null;

/** Validated env. Lazy so `next build` works without secrets; throws a readable error on first use. */
export function env(): Env {
  if (cached) return cached;
  const r = schema.safeParse(process.env);
  if (!r.success) {
    throw new Error('Invalid environment: ' + r.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; '));
  }
  cached = r.data;
  return cached;
}

export type AiInfo = { provider: 'openrouter' | null; model: string; fallbacks: string[]; rpm: number; rpd: number };

/** Active AI model(s) and request budget. provider=null means keyword/template fallback. */
export function aiInfo(): AiInfo {
  const e = env();
  return {
    provider: e.OPENROUTER_API_KEY ? 'openrouter' : null,
    model: e.OPENROUTER_MODEL,
    fallbacks: e.OPENROUTER_FALLBACK_MODELS.split(',').map((m) => m.trim()).filter(Boolean),
    rpm: e.AI_RPM,
    rpd: e.AI_RPD,
  };
}
export const hasAI = () => aiInfo().provider !== null;
export const hasNtfy = () => !!env().NTFY_TOPIC;
export const hasEmail = () => !!env().SMTP_HOST && !!env().ALERT_EMAIL_TO;
