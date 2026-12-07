// Pakistan Standard Time is a fixed UTC+5 (no DST).
const PKT_OFFSET_MS = 5 * 3600 * 1000;

export const pktDate = (d: Date = new Date()) => new Date(d.getTime() + PKT_OFFSET_MS).toISOString().slice(0, 10);

/** UTC instant of 00:00 PKT on the PKT day containing `d`. */
export function startOfPktDay(d: Date = new Date()): Date {
  return new Date(Date.parse(pktDate(d) + 'T00:00:00Z') - PKT_OFFSET_MS);
}

export const addDays = (d: Date, n: number) => new Date(d.getTime() + n * 86400000);
export const addMinutes = (d: Date, n: number) => new Date(d.getTime() + n * 60000);

export function timeAgo(d: Date | string | null | undefined): string {
  if (!d) return '—';
  const s = Math.round((Date.now() - new Date(d).getTime()) / 1000);
  if (s < 60) return `${s}s ago`;
  if (s < 3600) return `${Math.round(s / 60)}m ago`;
  if (s < 86400) return `${Math.round(s / 3600)}h ago`;
  return `${Math.round(s / 86400)}d ago`;
}

export const fmtPkt = (d: Date | string | null | undefined) =>
  d ? new Date(d).toLocaleString('en-GB', { timeZone: 'Asia/Karachi', day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }) : '—';
