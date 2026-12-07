import Nav from '@/components/Nav';

export const dynamic = 'force-dynamic';

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <Nav />
      <main className="max-w-6xl mx-auto px-4 py-5 space-y-5">{children}</main>
    </>
  );
}
