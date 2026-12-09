const SERVICE_LABEL: Record<string, string> = {
  web_app: 'Web app', mobile_app: 'Mobile app', ai_automation: 'AI automation', chatbot: 'Chatbot',
  whatsapp_bot: 'WhatsApp bot', custom_software: 'Custom software', saas: 'SaaS / MVP', other: 'Other',
  voice_agent: 'Voice agent', ecommerce: 'E-commerce',
};
export const serviceLabel = (s: string | null | undefined) => SERVICE_LABEL[s ?? ''] ?? s ?? '—';

/** Prospects imported from a company list have no person yet (name = ''). */
export const needsPerson = (p: { name: string }) => !p.name.trim();
export const prospectLabel = (p: { name: string; company?: string | null }) =>
  p.name.trim() || `${p.company || 'Unknown company'} · person needed`;
/** LinkedIn people search for the target role at a company. Opens in the user's own browser; nothing is fetched by the app. */
export const linkedinSearchUrl = (p: { title?: string | null; company?: string | null }) =>
  'https://www.linkedin.com/search/results/people/?keywords=' +
  encodeURIComponent([String(p.title ?? '').split('/')[0].trim(), p.company ?? ''].filter(Boolean).join(' '));
