// Edge-safe (Web Crypto) so middleware can use it.
export const SESSION_COOKIE = 'lr_session';

const hex = (buf: ArrayBuffer) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');

/** Session token = HMAC(secret, password). Changing ADMIN_PASSWORD or SESSION_SECRET logs every session out. */
export async function sessionToken(password: string, secret: string): Promise<string> {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return hex(await crypto.subtle.sign('HMAC', key, enc.encode('admin:' + password)));
}

export function safeEqual(a: string, b: string): boolean {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}

/** Cron callers send `Authorization: Bearer <CRON_SECRET>` (Vercel cron does this) or `x-cron-secret`. */
export function isCronAuthorized(headers: Headers, secret: string): boolean {
  if (!secret) return false;
  const bearer = (headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
  return safeEqual(bearer, secret) || safeEqual(headers.get('x-cron-secret') || '', secret);
}

/** Signature for one-tap lead actions in push notifications / emails (no login needed, can't be forged). */
export async function actionSig(leadId: number, status: string, secret: string): Promise<string> {
  return (await sessionToken(`lead:${leadId}:${status}`, secret)).slice(0, 24);
}
