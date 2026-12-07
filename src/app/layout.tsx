import type { Metadata, Viewport } from 'next';
import './globals.css';

export const metadata: Metadata = { title: 'LeadRadar · GoSoft Labs', description: 'Lead radar and outreach assistant' };
export const viewport: Viewport = { width: 'device-width', initialScale: 1, themeColor: '#16a34a' };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return <html lang="en"><body>{children}</body></html>;
}
