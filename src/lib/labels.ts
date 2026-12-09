const SERVICE_LABEL: Record<string, string> = {
  web_app: 'Web app', mobile_app: 'Mobile app', ai_automation: 'AI automation', chatbot: 'Chatbot',
  whatsapp_bot: 'WhatsApp bot', custom_software: 'Custom software', saas: 'SaaS / MVP', other: 'Other',
  voice_agent: 'Voice agent', ecommerce: 'E-commerce',
};
export const serviceLabel = (s: string | null | undefined) => SERVICE_LABEL[s ?? ''] ?? s ?? '—';
