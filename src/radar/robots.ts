// Minimal robots.txt check (User-agent groups + longest-match Allow/Disallow).

export function isAllowedByRobots(robotsTxt: string, path: string, agent = 'leadradar'): boolean {
  type Group = { agents: string[]; rules: { allow: boolean; path: string }[] };
  const groups: Group[] = [];
  let cur: Group | null = null;
  let lastWasAgent = false;
  for (const raw of robotsTxt.split(/\r?\n/)) {
    const line = raw.replace(/#.*$/, '').trim();
    const m = line.match(/^([a-z-]+)\s*:\s*(.*)$/i);
    if (!m) continue;
    const [, k, v] = m; const key = k.toLowerCase();
    if (key === 'user-agent') {
      if (!cur || !lastWasAgent) { cur = { agents: [], rules: [] }; groups.push(cur); }
      cur.agents.push(v.toLowerCase()); lastWasAgent = true;
    } else if ((key === 'allow' || key === 'disallow') && cur) {
      lastWasAgent = false;
      if (v) cur.rules.push({ allow: key === 'allow', path: v });
    } else lastWasAgent = false;
  }
  const a = agent.toLowerCase();
  const group = groups.find((g) => g.agents.some((x) => x !== '*' && a.includes(x))) ?? groups.find((g) => g.agents.includes('*'));
  if (!group) return true;
  const toRe = (p: string) => new RegExp('^' + p.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\\\$$/, '$'));
  let best: { allow: boolean; len: number } | null = null;
  for (const r of group.rules) {
    if (toRe(r.path).test(path) && (!best || r.path.length > best.len || (r.path.length === best.len && r.allow))) best = { allow: r.allow, len: r.path.length };
  }
  return best ? best.allow : true;
}

const cache = new Map<string, { txt: string; at: number }>();

export async function robotsAllows(url: string, userAgent: string): Promise<boolean> {
  const u = new URL(url);
  const key = u.origin;
  let entry = cache.get(key);
  if (!entry || Date.now() - entry.at > 6 * 3600_000) {
    let txt = '';
    try {
      const r = await fetch(`${u.origin}/robots.txt`, { headers: { 'User-Agent': userAgent }, signal: AbortSignal.timeout(8000) });
      if (r.ok) txt = await r.text();
    } catch { /* unreachable robots.txt => treat as allowed */ }
    entry = { txt, at: Date.now() };
    cache.set(key, entry);
  }
  return isAllowedByRobots(entry.txt, u.pathname + u.search, userAgent);
}
