'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';

const LINKS = [
  ['/', 'Home'], ['/leads', 'Leads'], ['/sources', 'Sources'],
  ['/outreach/queue', 'Queue'], ['/outreach/tasks', 'Messages'], ['/outreach/pipeline', 'Pipeline'], ['/outreach/import', 'Import'],
  ['/outreach/analytics', 'Analytics'], ['/segments', 'Offers'], ['/reply-helper', 'Reply helper'], ['/settings', 'Settings'],
] as const;

export default function Nav() {
  const path = usePathname();
  const active = (href: string) => (href === '/' ? path === '/' : path.startsWith(href));
  return (
    <header className="sticky top-0 z-20 bg-slate-900 text-white">
      <div className="max-w-6xl mx-auto flex items-center gap-3 px-4 h-12">
        <Link href="/" className="flex items-center gap-2 font-bold"><img src="/icon.svg" alt="" className="h-7 w-7" />LeadRadar</Link>
        <form action="/api/auth/logout" method="post" className="ml-auto"><button className="text-xs text-slate-400 hover:text-white">Log out</button></form>
      </div>
      <nav className="max-w-6xl mx-auto flex gap-1 overflow-x-auto px-3 pb-2 no-scrollbar">
        {LINKS.map(([href, label]) => (
          <Link key={href} href={href} className={`whitespace-nowrap rounded-lg px-3 py-1.5 text-sm font-medium ${active(href) ? 'bg-brand text-white' : 'text-slate-300 hover:bg-slate-800'}`}>{label}</Link>
        ))}
      </nav>
    </header>
  );
}
