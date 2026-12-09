'use client';
import { useCallback, useEffect, useRef, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { quickDraftAction, quickNotAFitAction, quickSentAction, quickSetPersonAction } from '@/actions/outreach';

export type FocusItem = {
  id: number; name: string; company: string; title: string; searchUrl: string; headline: string; meta: string;
  url: string | null; note: string; angle: string | null;
};

async function copy(text: string) {
  try { await navigator.clipboard.writeText(text); return true; } catch {
    const t = document.createElement('textarea'); t.value = text; document.body.appendChild(t); t.select();
    const ok = document.execCommand('copy'); t.remove(); return ok;
  }
}

/** Copies the note, then opens the LinkedIn profile in a new tab. Nothing is sent: the human clicks Send on LinkedIn. */
export function OpenAndCopy({ url, note, className = 'btn-primary btn-sm' }: { url: string | null; note: string; className?: string }) {
  const [done, setDone] = useState(false);
  if (!url) return null;
  return (
    <button type="button" className={className} onClick={async () => {
      if (note) await copy(note);
      window.open(url, '_blank', 'noopener');
      setDone(true); setTimeout(() => setDone(false), 2000);
    }}>{done ? 'Note copied ✓' : note ? 'Open profile + copy note ↗' : 'Open profile ↗'}</button>
  );
}

export default function FocusQueue({ items, cap, sent: sent0 }: { items: FocusItem[]; cap: number; sent: number }) {
  const router = useRouter();
  const [list, setList] = useState(items);
  const [i, setI] = useState(0);
  const [note, setNote] = useState(items[0]?.note ?? '');
  const [sent, setSent] = useState(sent0);
  const [opened, setOpened] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const ta = useRef<HTMLTextAreaElement>(null);
  const nameRef = useRef<HTMLInputElement>(null);
  const [pName, setPName] = useState('');
  const [pUrl, setPUrl] = useState('');
  const cur = list[i];
  const noPerson = !!cur && !cur.name.trim();

  const go = useCallback((idx: number, l = list) => {
    const n = l.length ? ((idx % l.length) + l.length) % l.length : 0;
    setI(n); setNote(l[n]?.note ?? ''); setOpened(false); setPName(''); setPUrl('');
  }, [list]);

  const remove = useCallback(() => {
    const l = list.filter((_, k) => k !== i);
    setList(l); go(i, l);
    router.refresh();
  }, [list, i, go, router]);

  const open = useCallback(async () => {
    if (!cur?.url) { setMsg('No LinkedIn URL for this prospect.'); return; }
    if (note) await copy(note);
    window.open(cur.url, '_blank', 'noopener');
    setOpened(true);
    setMsg(note ? 'Note copied. On LinkedIn: Connect → Add a note → Ctrl+V → Send. Then come back and press S.' : 'No note yet: press D to draft one.');
  }, [cur, note]);

  const markSent = useCallback(() => {
    if (!cur) return;
    start(async () => {
      const r = await quickSentAction(cur.id, note);
      if (!r.ok) { setMsg(r.error); return; }
      setSent((s) => s + 1); setMsg(`✓ ${cur.name || cur.company} marked as sent.`); remove();
    });
  }, [cur, note, remove]);

  const notFit = useCallback(() => {
    if (!cur) return;
    start(async () => { await quickNotAFitAction(cur.id); setMsg(`${cur.name || cur.company} marked not a fit.`); remove(); });
  }, [cur, remove]);

  const draft = useCallback(() => {
    if (!cur) return;
    start(async () => {
      const r = await quickDraftAction(cur.id);
      if (!r.ok) { setMsg(r.error); return; }
      setNote(r.note ?? '');
      setList((l) => l.map((x) => (x.id === cur.id ? { ...x, note: r.note ?? '', angle: r.angle ?? x.angle } : x)));
      setMsg('Note drafted.');
    });
  }, [cur]);

  const find = useCallback(() => {
    if (!cur) return;
    window.open(cur.searchUrl, '_blank', 'noopener');
    setMsg(`Pick the ${cur.title || 'owner'} of ${cur.company}, copy their name and profile link, paste them here.`);
    setTimeout(() => nameRef.current?.focus(), 50);
  }, [cur]);

  const savePerson = useCallback(() => {
    if (!cur) return;
    start(async () => {
      const r = await quickSetPersonAction(cur.id, pName, pUrl);
      if (!r.ok) { setMsg(r.error); return; }
      const upd = { ...cur, name: r.name ?? pName, url: r.url ?? null, note: r.note ?? '', angle: r.angle ?? cur.angle,
        headline: [cur.title, cur.company].filter(Boolean).join(' · ') };
      setList((l) => l.map((x) => (x.id === cur.id ? upd : x)));
      setNote(r.note ?? ''); setPName(''); setPUrl('');
      (document.activeElement as HTMLElement | null)?.blur();
      setMsg(r.note ? 'Person saved and note drafted. Press O to open their profile.' : 'Person saved. Press D to draft the note.');
    });
  }, [cur, pName, pUrl]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || pending) return;
      const el = document.activeElement;
      if (el instanceof HTMLTextAreaElement || el instanceof HTMLInputElement) { if (e.key === 'Escape') (el as HTMLElement).blur(); return; }
      const k = e.key.toLowerCase();
      if (noPerson) {
        if (k === 'f' || k === 'enter') { e.preventDefault(); find(); }
        else if (k === 'n' || k === 'arrowright') { e.preventDefault(); go(i + 1); }
        else if (k === 'p' || k === 'arrowleft') { e.preventDefault(); go(i - 1); }
        else if (k === 'x') { e.preventDefault(); notFit(); }
        return;
      }
      if (k === 'o' || k === 'enter') { e.preventDefault(); open(); }
      else if (k === 's') { e.preventDefault(); markSent(); }
      else if (k === 'n' || k === 'arrowright') { e.preventDefault(); go(i + 1); }
      else if (k === 'p' || k === 'arrowleft') { e.preventDefault(); go(i - 1); }
      else if (k === 'x') { e.preventDefault(); notFit(); }
      else if (k === 'd') { e.preventDefault(); draft(); }
      else if (k === 'e') { e.preventDefault(); ta.current?.focus(); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, markSent, go, notFit, draft, find, noPerson, i, pending]);

  if (!cur) return <div className="card text-center py-8"><div className="text-lg font-semibold">Queue done 🎉</div><p className="muted">{sent} of {cap} sent today.</p></div>;

  const Key = ({ k }: { k: string }) => <kbd className="ml-1 rounded border border-current/30 px-1 text-[10px] opacity-70">{k}</kbd>;

  if (noPerson) return (
    <div className="card space-y-3 border-amber-300">
      <div className="flex items-center text-xs text-slate-500">
        <span className="mr-auto">Prospect {i + 1} of {list.length}</span>
        <span><b className="text-slate-700">{sent}</b>/{cap} sent today</span>
      </div>
      <div>
        <div className="text-lg font-semibold">{cur.company}</div>
        <div className="text-sm text-amber-700">Person needed: find the {cur.title || 'owner'} on LinkedIn</div>
        {cur.meta && <div className="text-xs text-slate-500">{cur.meta}</div>}
      </div>
      <form className="space-y-1.5" onSubmit={(e) => { e.preventDefault(); savePerson(); }}>
        <input ref={nameRef} value={pName} onChange={(e) => setPName(e.target.value)} required placeholder="Person's full name" className="input text-sm" />
        <input value={pUrl} onChange={(e) => setPUrl(e.target.value)} required placeholder="https://www.linkedin.com/in/…" className="input text-sm" />
        <div className="flex flex-wrap gap-1.5">
          <button type="button" className="btn-primary" onClick={find} disabled={pending}>Find on LinkedIn ↗<Key k="F" /></button>
          <button type="submit" className="btn-primary" disabled={pending || !pName.trim() || !pUrl.trim()}>Save + draft note<Key k="↵" /></button>
          <button type="button" className="btn-ghost" onClick={() => go(i + 1)} disabled={pending}>Skip<Key k="→" /></button>
          <button type="button" className="btn-ghost" onClick={notFit} disabled={pending}>Not a fit<Key k="X" /></button>
        </div>
      </form>
      {pending && <p className="text-xs text-slate-500">Saving and drafting…</p>}
      {msg && !pending && <p className="text-xs text-slate-600">{msg}</p>}
      <p className="text-[11px] text-slate-400">Keys: F find on LinkedIn · Enter (in the boxes) save · → skip · X not a fit · Esc leave a box.</p>
    </div>
  );

  return (
    <div className="card space-y-3 border-brand/40">
      <div className="flex items-center text-xs text-slate-500">
        <span className="mr-auto">Prospect {i + 1} of {list.length}</span>
        <span><b className="text-slate-700">{sent}</b>/{cap} sent today</span>
      </div>
      <div>
        <div className="text-lg font-semibold">{cur.name}</div>
        {cur.headline && <div className="text-sm text-slate-600">{cur.headline}</div>}
        {cur.meta && <div className="text-xs text-slate-500">{cur.meta}</div>}
      </div>
      {cur.angle && <div className="text-xs bg-slate-50 rounded-lg p-2"><b>Angle:</b> {cur.angle}</div>}
      <div className="space-y-1">
        <textarea ref={ta} value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} rows={4} className="input text-sm" placeholder="No note yet. Press D to draft one." />
        <div className={`text-xs ${note.length > 280 ? 'text-amber-600' : 'text-slate-400'}`}>{note.length}/300 · edits are saved when you mark Sent</div>
      </div>
      <div className="flex flex-wrap gap-1.5">
        <button type="button" className="btn-primary" onClick={open} disabled={pending || !cur.url}>{opened ? 'Re-open + copy' : 'Open profile + copy note'} ↗<Key k="O" /></button>
        <button type="button" className={opened ? 'btn-primary' : 'btn-ghost'} onClick={markSent} disabled={pending}>✓ Sent<Key k="S" /></button>
        <button type="button" className="btn-ghost" onClick={() => go(i + 1)} disabled={pending}>Skip<Key k="→" /></button>
        <button type="button" className="btn-ghost" onClick={draft} disabled={pending}>{note ? 'Redraft' : 'Draft note'}<Key k="D" /></button>
        <button type="button" className="btn-ghost" onClick={notFit} disabled={pending}>Not a fit<Key k="X" /></button>
      </div>
      {pending && <p className="text-xs text-slate-500">Working…</p>}
      {msg && !pending && <p className="text-xs text-slate-600">{msg}</p>}
      <p className="text-[11px] text-slate-400">Keys: O open+copy · S sent · → skip · ← back · D draft · E edit note · X not a fit. Nothing is sent automatically: you click Send on LinkedIn.</p>
    </div>
  );
}
