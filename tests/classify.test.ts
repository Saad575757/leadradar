import { describe, expect, it } from 'vitest';
import { parseClassifications } from '@/ai/classify';
import { extractJson } from '@/ai/llm';

const item = (o: Record<string, unknown>) => ({ id: 1, is_lead: true, service_type: 'web_app', budget_hint: '$2k', urgency: 'high', region: 'UAE', score: 88, reason: 'clear', suggested_reply: 'Hi? ', ...o });

describe('parseClassifications', () => {
  it('accepts {items:[...]} and plain arrays, fenced or not', () => {
    expect(parseClassifications(JSON.stringify({ items: [item({})] }), [1])).toHaveLength(1);
    expect(parseClassifications('```json\n' + JSON.stringify([item({})]) + '\n```', [1])).toHaveLength(1);
  });
  it('clamps score, normalizes enums, nulls placeholders', () => {
    const [c] = parseClassifications(JSON.stringify({ items: [item({ score: 140, urgency: 'HIGH', service_type: 'website', budget_hint: 'unknown', region: '' })] }), [1]);
    expect(c.score).toBe(100);
    expect(c.urgency).toBe('high');
    expect(c.service_type).toBe('other');
    expect(c.budget_hint).toBeNull();
    expect(c.region).toBeNull();
  });
  it('a non-lead can never score above 39', () => {
    const [c] = parseClassifications(JSON.stringify([item({ is_lead: false, score: 90 })]), [1]);
    expect(c.score).toBe(39);
  });
  it('drops items with unexpected ids or broken shape', () => {
    const out = parseClassifications(JSON.stringify([item({ id: 99 }), { id: 1 }, item({ id: 2, is_lead: 'true' })]), [1, 2]);
    expect(out.map((c) => c.id)).toEqual([2]);
    expect(out[0].is_lead).toBe(true);
  });
  it('extractJson tolerates leading prose', () => {
    expect(extractJson('Here you go: {"a":1} thanks')).toEqual({ a: 1 });
    expect(() => extractJson('no json here')).toThrow();
  });
  it('extractJson strips <think> blocks from reasoning models', () => {
    expect(extractJson('<think>maybe {"x":0}</think> {"items":[]}')).toEqual({ items: [] });
  });
});
