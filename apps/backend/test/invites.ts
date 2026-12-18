import type { Mailer, MailMessage } from '../src/mail/mailer';

/** The password e2e staff choose when they accept an invite (T41). */
export const STAFF_PASSWORD = 'Staff-Horse-42';

/** Keeps every message, so tests can follow the links in them. */
export class InboxMailer implements Mailer {
  sent: MailMessage[] = [];
  send(message: MailMessage) {
    this.sent.push(message);
    return Promise.resolve();
  }
}

/** The token from the latest invite emailed to `email`. */
export function inviteToken(mailer: InboxMailer, email: string): string {
  const mail = [...mailer.sent]
    .reverse()
    .find((m) => m.kind === 'staff-invite' && m.to === email);
  const token = mail?.link && new URL(mail.link).searchParams.get('token');
  if (!token) throw new Error(`No invite email for ${email}`);
  return token;
}
