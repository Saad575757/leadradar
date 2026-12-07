// Standard normal CDF via Abramowitz-Stegun erf approximation (|error| < 1.5e-7).
function erf(x: number) {
  const s = Math.sign(x); x = Math.abs(x);
  const t = 1 / (1 + 0.3275911 * x);
  const y = 1 - ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x);
  return s * y;
}
export const normCdf = (z: number) => 0.5 * (1 + erf(z / Math.SQRT2));

export const rate = (num: number, den: number) => (den > 0 ? num / den : 0);

/** Two-proportion z-test (pooled). Returns two-sided p. */
export function twoProportionTest(s1: number, n1: number, s2: number, n2: number) {
  if (n1 === 0 || n2 === 0) return { z: 0, p: 1 };
  const p = (s1 + s2) / (n1 + n2);
  const se = Math.sqrt(p * (1 - p) * (1 / n1 + 1 / n2));
  if (se === 0) return { z: 0, p: 1 };
  const z = (s1 / n1 - s2 / n2) / se;
  return { z, p: 2 * (1 - normCdf(Math.abs(z))) };
}

export type AbVerdict = { winner: 'A' | 'B' | null; leader: 'A' | 'B' | null; p: number; label: string };

/** Declare a winner only with enough samples on both sides and p < 0.05. */
export function abVerdict(a: { s: number; n: number }, b: { s: number; n: number }, minN = 20): AbVerdict {
  const ra = rate(a.s, a.n), rb = rate(b.s, b.n);
  const leader = ra === rb ? null : ra > rb ? 'A' : 'B';
  const { p } = twoProportionTest(a.s, a.n, b.s, b.n);
  if (a.n < minN || b.n < minN) return { winner: null, leader, p, label: `Need ${minN}+ per variant (A ${a.n}, B ${b.n})` };
  if (p < 0.05 && leader) return { winner: leader, leader, p, label: `Variant ${leader} wins (p=${p.toFixed(3)})` };
  return { winner: null, leader, p, label: leader ? `${leader} leading, not significant (p=${p.toFixed(2)})` : 'Tied' };
}
