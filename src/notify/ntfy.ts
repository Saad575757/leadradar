import { env } from '@/env';

export type NtfyAction =
  | { action: 'view'; label: string; url: string; clear?: boolean }
  | { action: 'http'; label: string; url: string; method?: 'POST' | 'GET'; clear?: boolean };

export type NtfyMessage = { title: string; message: string; priority?: 1 | 2 | 3 | 4 | 5; tags?: string[]; click?: string; actions?: NtfyAction[] };

/** Publish to an ntfy topic (https://ntfy.sh, free). The topic name is the secret: keep it long and random. */
export async function publishNtfy(m: NtfyMessage) {
  const { NTFY_SERVER, NTFY_TOPIC, NTFY_TOKEN } = env();
  if (!NTFY_TOPIC) throw new Error('NTFY_TOPIC is not set');
  const r = await fetch(NTFY_SERVER.replace(/\/$/, ''), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(NTFY_TOKEN ? { Authorization: `Bearer ${NTFY_TOKEN}` } : {}) },
    body: JSON.stringify({ topic: NTFY_TOPIC, ...m, message: m.message.slice(0, 3900), actions: m.actions?.slice(0, 3) }),
    signal: AbortSignal.timeout(15000),
  });
  if (r.status === 429) throw new Error('ntfy 429: too many messages, will retry next run');
  if (!r.ok) throw new Error(`ntfy HTTP ${r.status}: ${(await r.text()).slice(0, 200)}`);
}
