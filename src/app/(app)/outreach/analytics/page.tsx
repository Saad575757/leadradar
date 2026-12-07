import { outreachAnalytics, acceptance, replyRate, type Funnel } from '@/outreach/analytics';
import type { AbVerdict } from '@/lib/stats';
import { Stat } from '@/components/ui';

const pct = (x: number) => `${Math.round(x * 100)}%`;

function Verdict({ v, title }: { v: AbVerdict; title: string }) {
  return (
    <div className={`rounded-xl p-3 text-sm ${v.winner ? 'bg-green-50 text-green-800' : 'bg-slate-50 text-slate-600'}`}>
      <div className="text-xs font-semibold uppercase tracking-wide">{title}</div>
      <div className="font-semibold">{v.winner ? `🏆 ${v.label}` : v.label}</div>
    </div>
  );
}

function Row({ name, f }: { name: string; f: Funnel }) {
  return (
    <tr className="border-t border-slate-100">
      <td className="py-1.5 pr-2 font-medium">{name}</td><td>{f.total}</td><td>{f.requested}</td>
      <td>{f.connected} <span className="text-slate-400">({pct(acceptance(f))})</span></td><td>{f.messaged}</td>
      <td>{f.replied} <span className="text-slate-400">({pct(replyRate(f))})</span></td><td>{f.meetings}</td><td>{f.won}</td>
    </tr>
  );
}

export default async function Analytics() {
  const a = await outreachAnalytics();
  const o = a.overall;
  return (
    <>
      <h1 className="h1">Outreach analytics</h1>
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <Stat label="Acceptance rate" value={pct(acceptance(o))} hint={`${o.connected}/${o.requested} requests`} />
        <Stat label="Reply rate" value={pct(replyRate(o))} hint={`${o.replied}/${o.messaged} messaged`} />
        <Stat label="Meetings" value={o.meetings} />
        <Stat label="Won" value={o.won} hint={`${o.lost} lost`} />
      </div>
      <div className="card space-y-3">
        <h2 className="font-semibold">A/B test: message variants</h2>
        <p className="muted">A = observation-led, B = question-led. New prospects are split 50/50; once a variant wins on reply rate (p &lt; 0.05, 20+ messaged each) new prospects get the winner 80% of the time.</p>
        <div className="grid md:grid-cols-2 gap-2"><Verdict v={a.ab.acceptance} title="Connection acceptance" /><Verdict v={a.ab.reply} title="Reply rate" /></div>
        <div className="overflow-x-auto"><table className="w-full text-sm"><thead className="text-left text-xs text-slate-500"><tr><th>Variant</th><th>Total</th><th>Req.</th><th>Accepted</th><th>Msg.</th><th>Replied</th><th>Meet.</th><th>Won</th></tr></thead>
          <tbody><Row name="A" f={a.byVariant.A} /><Row name="B" f={a.byVariant.B} /></tbody></table></div>
      </div>
      <div className="card space-y-2">
        <h2 className="font-semibold">By segment</h2>
        <div className="overflow-x-auto"><table className="w-full text-sm min-w-[560px]"><thead className="text-left text-xs text-slate-500"><tr><th>Segment</th><th>Total</th><th>Req.</th><th>Accepted</th><th>Msg.</th><th>Replied</th><th>Meet.</th><th>Won</th></tr></thead>
          <tbody>{a.bySegment.map(([name, s]) => <Row key={name} name={name} f={s.all} />)}</tbody></table></div>
        {a.bySegment.length === 0 && <p className="muted">No prospects yet.</p>}
      </div>
      <div className="card space-y-2">
        <h2 className="font-semibold">Segment × variant</h2>
        <div className="overflow-x-auto"><table className="w-full text-sm min-w-[560px]"><thead className="text-left text-xs text-slate-500"><tr><th>Segment / variant</th><th>Total</th><th>Req.</th><th>Accepted</th><th>Msg.</th><th>Replied</th><th>Meet.</th><th>Won</th></tr></thead>
          <tbody>{a.bySegment.flatMap(([name, s]) => [<Row key={name + 'A'} name={`${name} · A`} f={s.A} />, <Row key={name + 'B'} name={`${name} · B`} f={s.B} />])}</tbody></table></div>
      </div>
    </>
  );
}
