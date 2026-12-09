import { prefilter, detectRegion, type ServiceType } from './prefilter';
import type { Classification } from '@/ai/classify';

const REPLY_HOOK: Record<ServiceType, string> = {
  whatsapp_bot: 'we recently shipped a WhatsApp AI agent that qualifies leads and books appointments',
  chatbot: 'we recently built an AI assistant that answers customer FAQs and hands off to humans',
  voice_agent: 'we build AI voice calling agents that answer enquiries and book appointments by phone',
  ecommerce: 'we build e-commerce and Shopify stores with order and WhatsApp follow-up automation',
  ai_automation: 'we recently automated an inbound-email-to-quotation workflow with AI',
  mobile_app: 'we have shipped cross-platform Flutter / React Native apps from MVP to store release',
  web_app: 'we build web apps and dashboards end to end (Next.js + Postgres)',
  custom_software: 'we have built custom CRM / ERP tools for SMEs',
  saas: 'we have taken several SaaS MVPs from idea to first paying users',
  other: 'we are a small software and AI automation studio',
};

/** Keyword-only fallback used when the AI is unavailable (no key / quota exhausted / repeated failures). */
export function heuristicClassify(id: number, title: string, body: string): Classification {
  const pf = prefilter(title, body);
  const text = `${title}\n${body}`;
  const service: ServiceType = pf.services[0] ?? 'other';
  const budget = text.match(/(\$|usd|aed|sar|pkr|£|€)\s?\d[\d,.]*\s?(k)?|\d[\d,.]*\s?(k)?\s?(usd|aed|sar|pkr|dollars)/i)?.[0] ?? null;
  const urgent = /\b(asap|urgent|immediately|this week|today|tomorrow|deadline)\b/i.test(text);
  let score = pf.pass ? 35 + pf.intent.length * 8 + pf.services.length * 6 + (budget ? 12 : 0) + (urgent ? 6 : 0) : 10;
  // Keywords alone can't confirm a real buyer: only a [Hiring] tag or an explicit budget lets it reach the alert range.
  const strong = /\[\s*hiring\s*\]/i.test(title) || !!budget;
  score = Math.max(0, Math.min(strong ? 80 : 65, score));
  const topic = title.replace(/\[[^\]]*\]/g, '').trim().slice(0, 80) || 'your project';
  return {
    id,
    is_lead: pf.pass && score >= 50,
    service_type: service,
    budget_hint: budget,
    urgency: urgent ? 'high' : 'medium',
    region: detectRegion(text),
    score,
    reason: pf.pass ? `Keyword match: ${[...pf.intent, ...pf.services].slice(0, 4).join(', ')} (heuristic, no AI)` : `No buying intent (${pf.excluded ?? 'keywords'})`,
    suggested_reply: `Hi! Saw your post about "${topic}". At GoSoft Labs ${REPLY_HOOK[service]}, so this is right in our lane. What's your timeline, and do you already have designs or a spec?`,
  };
}
