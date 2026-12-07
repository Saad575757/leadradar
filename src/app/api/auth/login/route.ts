import { NextResponse } from 'next/server';
import { env } from '@/env';
import { SESSION_COOKIE, safeEqual, sessionToken } from '@/lib/auth';

export async function POST(req: Request) {
  const form = await req.formData();
  const password = String(form.get('password') ?? '');
  const next = String(form.get('next') ?? '/');
  const { ADMIN_PASSWORD, SESSION_SECRET } = env();
  const base = new URL(req.url);
  if (!safeEqual(password, ADMIN_PASSWORD)) {
    await new Promise((r) => setTimeout(r, 800)); // slow down guessing
    return NextResponse.redirect(new URL('/login?error=1', base), 303);
  }
  const safeNext = next.startsWith('/') && !next.startsWith('//') ? next : '/';
  const res = NextResponse.redirect(new URL(safeNext, base), 303);
  res.cookies.set(SESSION_COOKIE, await sessionToken(ADMIN_PASSWORD, SESSION_SECRET), {
    httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'lax', path: '/', maxAge: 60 * 60 * 24 * 30,
  });
  return res;
}
