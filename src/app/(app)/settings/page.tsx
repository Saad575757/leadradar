import { aiInfo, env } from '@/env';
import { usage } from '@/ai/llm';
import { saveSettingsAction, sendDigestNow, testNotifications } from '@/actions/radar';
import Submit from '@/components/Submit';
import { Flash } from '@/components/ui';
import { getSettings, HARD_MAX_CONNECTS } from '@/lib/settings';

export default async function SettingsPage({ searchParams }: { searchParams: Promise<{ msg?: string }> }) {
  const { msg } = await searchParams;
  const s = await getSettings();
  const e = env();
  const u = await usage();
  const ai = aiInfo();
  const ok = (b: boolean) => (b ? <span className="text-green-600 font-semibold">configured</span> : <span className="text-red-600 font-semibold">missing</span>);
  return (
    <>
      <h1 className="h1">Settings</h1>
      <Flash msg={msg} />
      <form action={saveSettingsAction} className="card space-y-4">
        <h2 className="font-semibold">Radar & outreach</h2>
        <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
          <div><label className="label">Alert threshold (score)</label><input name="scoreThreshold" type="number" min={0} max={100} defaultValue={s.scoreThreshold} className="input" /></div>
          <div><label className="label">Ignore posts older than (h)</label><input name="maxAgeHours" type="number" min={1} defaultValue={s.maxAgeHours} className="input" /></div>
          <div><label className="label">Posts per AI call</label><input name="batchSize" type="number" min={1} max={15} defaultValue={s.batchSize} className="input" /></div>
          <div><label className="label">AI calls per run</label><input name="maxBatchesPerRun" type="number" min={1} max={10} defaultValue={s.maxBatchesPerRun} className="input" /></div>
          <div><label className="label">LinkedIn requests/day (max {HARD_MAX_CONNECTS})</label><input name="dailyConnectCap" type="number" min={1} max={HARD_MAX_CONNECTS} defaultValue={s.dailyConnectCap} className="input" /></div>
        </div>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="digestEnabled" defaultChecked={s.digestEnabled} /> Send the 9:00 PKT digest (email)</label>
        <div><label className="label">Agency profile (used in every AI prompt)</label><textarea name="agencyProfile" rows={3} defaultValue={s.agencyProfile} className="input" /></div>
        <div><label className="label">Past project types, one per line (replies mention the most relevant one)</label><textarea name="pastProjects" rows={7} defaultValue={s.pastProjects.join('\n')} className="input" /></div>
        <Submit>Save settings</Submit>
      </form>

      <div className="grid md:grid-cols-2 gap-4">
        <div className="card space-y-2 text-sm">
          <h2 className="font-semibold">AI</h2>
          <div>Provider: {ai.provider ? <span className="text-green-600 font-semibold">{ai.provider}</span> : <span className="text-red-600 font-semibold">none (keyword fallback)</span>}</div>
          <div>Model: <code>{ai.model}</code>{ai.fallbacks.length > 0 && <> · backup <code>{ai.fallbacks.join(', ')}</code></>}</div>
          <div>Budget: {u.minute}/{u.rpm} this minute · {u.day}/{u.rpd} today (AI_RPM / AI_RPD)</div>
        </div>
        <div className="card space-y-2 text-sm">
          <h2 className="font-semibold">Alerts</h2>
          <div>ntfy push (hot leads): {ok(!!e.NTFY_TOPIC)}{e.NTFY_TOPIC && <> · topic <code className="break-all">{e.NTFY_TOPIC}</code></>}</div>
          <div>Email (daily digest): {ok(!!e.SMTP_HOST && !!e.ALERT_EMAIL_TO)}{e.ALERT_EMAIL_TO && <> · to {e.ALERT_EMAIL_TO}</>}</div>
          <div className="flex flex-wrap gap-2 pt-1">
            <form action={testNotifications}><Submit className="btn-ghost btn-sm" pendingText="Sending…">Send test alert</Submit></form>
            <form action={sendDigestNow}><Submit className="btn-ghost btn-sm" pendingText="Sending…">Send digest now</Submit></form>
          </div>
          <p className="text-xs text-slate-500">In the ntfy app tap “+”, keep the default server (ntfy.sh) and subscribe to the topic above. Contacted/Skip buttons need the deployed https APP_URL.</p>
        </div>
      </div>
    </>
  );
}
