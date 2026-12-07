export default async function Login({ searchParams }: { searchParams: Promise<{ error?: string; next?: string }> }) {
  const sp = await searchParams;
  return (
    <main className="min-h-screen grid place-items-center p-4 bg-slate-900">
      <form action="/api/auth/login" method="post" className="w-full max-w-sm card space-y-4">
        <div className="flex items-center gap-3">
          <img src="/icon.svg" alt="" className="h-10 w-10" />
          <div><div className="font-bold text-lg">LeadRadar</div><div className="muted text-xs">GoSoft Labs</div></div>
        </div>
        <input type="hidden" name="next" value={sp.next ?? '/'} />
        <div><label className="label">Password</label><input className="input" type="password" name="password" autoFocus required autoComplete="current-password" /></div>
        {sp.error && <p className="text-sm text-red-600">Wrong password.</p>}
        <button className="btn-primary w-full">Sign in</button>
      </form>
    </main>
  );
}
