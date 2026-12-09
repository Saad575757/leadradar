import { describe, expect, it } from 'vitest';
import { detectRegion, prefilter } from '@/radar/prefilter';
import { heuristicClassify } from '@/radar/heuristic';

describe('prefilter', () => {
  it('passes a clear buyer post', () => {
    const r = prefilter('[Hiring] Need a developer to build a WhatsApp bot for my clinic', 'Budget $800, need it ASAP');
    expect(r.pass).toBe(true);
    expect(r.services).toContain('whatsapp_bot');
    expect(r.intent).toEqual(expect.arrayContaining(['[hiring]', 'budget']));
    expect(r.score).toBeGreaterThan(50);
  });
  it('rejects people offering services', () => {
    expect(prefilter('[For Hire] Full-stack developer, React/Node, available now', 'Check out my portfolio').pass).toBe(false);
    expect(prefilter('Hire me: I build mobile apps', '').pass).toBe(false);
    expect(prefilter('SEEKING WORK - Remote - Flutter developer', 'looking for clients').pass).toBe(false);
  });
  it('rejects showcases and plain discussion', () => {
    expect(prefilter('I built a chatbot that summarizes emails', 'Here is how it works').pass).toBe(false);
    expect(prefilter('What do you think about React Server Components?', '').pass).toBe(false);
  });
  it('needs both intent and a service', () => {
    expect(prefilter('Looking for a cofounder', 'marketing background').pass).toBe(false);
    expect(prefilter('Looking for an agency to build our SaaS MVP', '').pass).toBe(true);
  });
  it('detects regions', () => {
    expect(detectRegion('Real estate agency in Dubai Marina')).toBe('UAE');
    expect(detectRegion('Clinic in Riyadh')).toBe('KSA');
    expect(detectRegion('based in Karachi')).toBe('Pakistan');
    expect(detectRegion('somewhere')).toBeNull();
  });
});

describe('heuristic scoring (AI fallback)', () => {
  it('scores a buyer post as a lead with a reply that ends in a question', () => {
    const c = heuristicClassify(1, '[Hiring] Need a Flutter mobile app for my restaurant', 'Budget 1500 USD, need it this week');
    expect(c.is_lead).toBe(true);
    expect(c.score).toBeGreaterThanOrEqual(60);
    expect(c.score).toBeLessThanOrEqual(85);
    expect(c.service_type).toBe('mobile_app');
    expect(c.budget_hint).toMatch(/1500/);
    expect(c.urgency).toBe('high');
    expect(c.suggested_reply.trim().endsWith('?')).toBe(true);
  });
  it('scores a non-lead low', () => {
    const c = heuristicClassify(2, '[For Hire] React developer', 'portfolio');
    expect(c.is_lead).toBe(false);
    expect(c.score).toBeLessThan(40);
  });
});

describe('job-seeker profiles (HN "Who wants to be hired?")', () => {
  it('excluded even with dev keywords', () => {
    const body = 'Location: Raipur, India\nRemote: Yes\nWilling to relocate: No\nTechnologies: React Native, Node.js\nLooking for contract work building mobile apps';
    expect(prefilter('Location: Raipur, India Remote: Yes', body).pass).toBe(false);
  });
  it('keyword-only fallback stays below the alert range without [Hiring] or a budget', () => {
    const c = heuristicClassify(3, 'Looking for someone to build a website and automate invoices', 'We need a developer for our small agency');
    expect(c.score).toBeLessThanOrEqual(65);
  });
});

describe('GoSoft service coverage', () => {
  const cases: [string, string, string][] = [
    ['Looking for someone to build an AI voice calling agent for our clinic', '', 'voice_agent'],
    ['Need a developer for a Shopify store', 'selling supplements online', 'ecommerce'],
    ['[Hiring] Invoice processing automation', 'we need OCR on supplier PDFs into Xero', 'ai_automation'],
    ['Looking for an agency to build a school management system', 'admin dashboard + parent app', 'custom_software'],
    ['Need a corporate website for our logistics company', 'budget $800', 'web_app'],
  ];
  it.each(cases)('passes: %s', (title, body, service) => {
    const r = prefilter(title, body);
    expect(r.pass).toBe(true);
    expect(r.services).toContain(service);
  });
});
