// Cheap keyword gate that runs before any LLM call. Pure: unit-tested.

export const SERVICE_TYPES = ['web_app', 'mobile_app', 'ai_automation', 'chatbot', 'whatsapp_bot', 'custom_software', 'saas', 'other'] as const;
export type ServiceType = (typeof SERVICE_TYPES)[number];

const INTENT: [string, RegExp][] = [
  ['[hiring]', /\[\s*hiring\s*\]|\[\s*task\s*\]/i],
  ['looking for', /\blooking for (a|an|someone|some|help|devs?|developers?|freelancers?|agency|agencies|team|partner)\b/i],
  ['need', /\b(i|we) need (a|an|someone|help|to (build|create|develop|automate))\b|\bneed(ed)? (a )?(dev|developer|freelancer|agency|programmer|coder)\b/i],
  ['hiring', /\bhiring\b|\bto hire\b|\bhire (a|an|someone)\b/i],
  ['seeking', /\bseeking (a |an )?(freelancer|developer|agency|contractor|cto|technical co-?founder)\b/i],
  ['who can build', /\b(who|anyone) (can|could) (build|make|develop|create|automate)\b/i],
  ['want built', /\bwant(ing)? (someone|to (build|create|develop|automate)|an? (app|website|bot))\b/i],
  ['recommendations', /\b(recommend|suggest)(ation)?s? (a|an|for)? ?(good )?(agency|developer|dev shop|freelancer)\b/i],
  ['budget', /\bbudget\b|\$\s?\d|\bwill pay\b|\bpaid (gig|project|task|work)\b|\busd\b|\baed\b|\bsar\b|\bpkr\b/i],
  ['quote', /\b(get|need|request(ing)?) (a )?quotes?\b|\bhow much (would|does|will) it cost\b/i],
  ['contract', /\bcontract(or)?\b|\bfreelance (project|gig|job)\b/i],
];

const SERVICES: Record<Exclude<ServiceType, 'other'>, RegExp[]> = {
  whatsapp_bot: [/\bwhats ?app\b/i],
  chatbot: [/\bchat ?bots?\b/i, /\b(ai|virtual) assistant\b/i, /\bvoice (agent|bot)\b/i, /\bcustomer support bot\b/i],
  ai_automation: [/\bautomat(e|ion|ing|ions)\b/i, /\bzapier\b/i, /\bn8n\b/i, /\bmake\.com\b/i, /\bai agents?\b/i, /\bllm\b/i, /\bgpt\b/i, /\bopenai\b/i, /\bscrap(er|ing)\b/i, /\bworkflow\b/i],
  mobile_app: [/\bmobile app\b/i, /\bios\b/i, /\bandroid\b/i, /\bflutter\b/i, /\breact native\b/i, /\bapp store\b/i, /\bapp developer\b/i, /\b(an|my|our) app\b/i],
  web_app: [/\bweb ?(app|application|platform|portal)\b/i, /\bwebsite\b/i, /\bdashboard\b/i, /\bportal\b/i, /\blanding page\b/i, /\bshopify\b/i, /\bwordpress\b/i, /\bnext\.?js\b/i, /\breact\b/i],
  custom_software: [/\bcustom (software|tool|system|solution)\b/i, /\bcrm\b/i, /\berp\b/i, /\binternal tool\b/i, /\b(software|full[- ]?stack|backend|web) (developer|engineer|dev)\b/i, /\bprogrammer\b/i, /\bapi integration\b/i, /\bintegrat(e|ion)\b/i],
  saas: [/\bsaas\b/i, /\bmvp\b/i, /\bprototype\b/i, /\btechnical co-?founder\b/i, /\bstartup idea\b/i],
};

/** Posts by people OFFERING services or looking for jobs: never leads for us. */
const EXCLUDE: [string, RegExp][] = [
  ['for hire', /\[\s*for hire\s*\]|\bfor hire\b/i],
  ['hire me', /\bhire me\b|\bavailable for (work|hire|projects)\b|\bopen to (work|opportunities)\b/i],
  ['job seeker', /\blooking for (a )?(work|job|jobs|clients|gigs|projects|internship|full[- ]?time (role|position))\b|\bseeking (work|employment)\b/i],
  ['self promo', /\b(i'?m|i am) an? (freelance|full[- ]?stack|web|mobile|software|ai) (developer|engineer|dev)\b|\bmy portfolio\b|\bcheck out my (portfolio|services)\b/i],
  ['job-seeker profile', /\bwilling to relocate\s*:|\bresum(e|é)\s*:|\bremote\s*:\s*(yes|no|ok)\b|\bwho wants to be hired\b/i],
  ['showcase', /\[\s*(showoff|show hn|launch|meta|discussion|offer)\s*\]|^show hn\b|\bi (just )?(built|launched|made) (a|an|my)\b/i],
];

export type PrefilterResult = { pass: boolean; score: number; intent: string[]; services: ServiceType[]; excluded: string | null };

export function prefilter(title: string, body = ''): PrefilterResult {
  const head = title || '';
  const text = `${head}\n${body || ''}`.slice(0, 6000);
  const excludedBy = EXCLUDE.find(([, re]) => re.test(head)) ?? EXCLUDE.slice(1).find(([, re]) => re.test(text.slice(0, 800)));
  const intent = INTENT.filter(([, re]) => re.test(text)).map(([k]) => k);
  const services = (Object.keys(SERVICES) as (keyof typeof SERVICES)[]).filter((k) => SERVICES[k].some((re) => re.test(text)));
  let score = Math.min(100, intent.length * 15 + services.length * 15 + (/\[\s*hiring\s*\]/i.test(head) ? 20 : 0));
  if (excludedBy) score = 0;
  return { pass: !excludedBy && intent.length > 0 && services.length > 0, score, intent, services, excluded: excludedBy ? excludedBy[0] : null };
}

const REGIONS: [string, RegExp][] = [
  ['UAE', /\b(uae|dubai|abu dhabi|sharjah|ajman|emirates)\b/i],
  ['KSA', /\b(ksa|saudi|riyadh|jeddah|dammam|mecca|makkah)\b/i],
  ['Pakistan', /\b(pakistan|karachi|lahore|islamabad|rawalpindi|faisalabad)\b/i],
  ['GCC', /\b(qatar|doha|kuwait|bahrain|oman|muscat)\b/i],
  ['UK', /\b(uk|united kingdom|london|manchester)\b/i],
  ['US', /\b(usa|united states|new york|california|texas|florida)\b/i],
];
export const detectRegion = (text: string) => REGIONS.find(([, re]) => re.test(text))?.[0] ?? null;
