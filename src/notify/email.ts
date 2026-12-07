import nodemailer from 'nodemailer';
import { env } from '@/env';

let transport: nodemailer.Transporter | null = null;

/** SMTP email (e.g. Hostinger mailbox). Port 465 = SSL, 587 = STARTTLS. */
export async function sendEmail(subject: string, html: string, text: string) {
  const e = env();
  if (!e.SMTP_HOST || !e.ALERT_EMAIL_TO) throw new Error('SMTP_HOST / ALERT_EMAIL_TO are not set');
  transport ??= nodemailer.createTransport({
    host: e.SMTP_HOST, port: e.SMTP_PORT, secure: e.SMTP_PORT === 465,
    auth: e.SMTP_USER ? { user: e.SMTP_USER, pass: e.SMTP_PASS } : undefined,
    connectionTimeout: 15000, greetingTimeout: 15000, socketTimeout: 20000,
  });
  await transport.sendMail({ from: e.SMTP_FROM || e.SMTP_USER, to: e.ALERT_EMAIL_TO, subject, html, text });
}
