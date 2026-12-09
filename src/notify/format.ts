import type { Lead } from '@/db/schema';
import { env } from '@/env';
import { actionSig } from '@/lib/auth';
import { serviceLabel } from '@/lib/labels';
import { truncate } from '@/lib/text';
import type { NtfyAction, NtfyMessage } from './ntfy';

export const appUrl = () => (env().APP_URL || '').replace(/\/$/, '');
const isPublic = () => /^https:\/\//.test(appUrl());

/** Signed one-tap link that sets a lead's status (works from a phone notification or an email, no login). */
export async function leadActionUrl(leadId: number, status: string) {
  return `${appUrl()}/api/notify/lead?id=${leadId}&s=${status}&sig=${await actionSig(leadId, status, env().SESSION_SECRET)}`;
}

export async function leadPush(l: Lead): Promise<NtfyMessage> {
  const meta = [serviceLabel(l.serviceType), l.budgetHint && `💰 ${l.budgetHint}`, l.urgency && `⏱ ${l.urgency}`, l.region && `🌍 ${l.region}`].filter(Boolean).join(' · ');
  const actions: NtfyAction[] = [{ action: 'view', label: 'Open post', url: l.url }];
  // Status buttons call back into the app, so they need the public (deployed) URL.
  if (isPublic()) {
    actions.push({ action: 'http', label: '✅ Contacted', url: await leadActionUrl(l.id, 'contacted'), method: 'POST', clear: true });
    actions.push({ action: 'http', label: '⏭ Skip', url: await leadActionUrl(l.id, 'skipped'), method: 'POST', clear: true });
  }
  return {
    title: `${l.score}/100 · ${truncate(l.title, 90)}`,
    message: [meta, l.reason ?? '', '', 'Draft reply (long-press to copy):', l.suggestedReply ?? ''].join('\n'),
    priority: (l.score ?? 0) >= 85 ? 5 : 4,
    tags: [(l.score ?? 0) >= 85 ? 'fire' : 'star', l.sourceKind],
    click: isPublic() ? `${appUrl()}/leads/${l.id}` : l.url,
    actions,
  };
}

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export async function leadEmail(l: Lead) {
  const meta = [serviceLabel(l.serviceType), l.budgetHint && `Budget: ${l.budgetHint}`, l.urgency && `Urgency: ${l.urgency}`, l.region && `Region: ${l.region}`].filter(Boolean).join(' · ');
  const btn = (href: string, label: string, bg: string) => `<a href="${esc(href)}" style="display:inline-block;padding:8px 14px;margin:0 6px 6px 0;border-radius:8px;background:${bg};color:#fff;text-decoration:none;font-weight:600">${label}</a>`;
  const buttons = [btn(l.url, 'Open post', '#0f172a')];
  // Email links also work with a local APP_URL (http://localhost:4100) when opened on this computer.
  if (appUrl()) buttons.push(btn(await leadActionUrl(l.id, 'contacted'), 'Contacted', '#16a34a'), btn(await leadActionUrl(l.id, 'skipped'), 'Skip', '#64748b'), btn(await leadActionUrl(l.id, 'won'), 'Won', '#ca8a04'));
  return {
    subject: `🔥 ${l.score}/100 · ${truncate(l.title, 80)}`,
    html: `<div style="font-family:Arial,sans-serif;max-width:600px"><h2 style="margin:0 0 6px">${esc(l.title)}</h2>
<p style="color:#475569;margin:0 0 8px">${esc(l.sourceName)} · ${esc(meta)}</p><p><i>${esc(l.reason ?? '')}</i></p>
<p style="margin:14px 0 4px"><b>Draft reply</b></p><div style="white-space:pre-wrap;background:#f1f5f9;border-radius:8px;padding:10px">${esc(l.suggestedReply ?? '')}</div>
<p style="margin-top:14px">${buttons.join('')}</p></div>`,
    text: `${l.title}\n${meta}\n${l.reason ?? ''}\n\nDraft reply:\n${l.suggestedReply ?? ''}\n\n${l.url}`,
  };
}
