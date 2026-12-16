import nodemailer, { type Transporter } from 'nodemailer';

export interface EmailOptions {
  to: string;
  subject: string;
  html: string;
  text: string;
  /** Shown as the sender's name, normally the school. */
  fromName?: string;
}

export interface EmailResult {
  /** True only when a mail provider accepted the message. */
  sent: boolean;
  error?: string;
  /** The problem is with the setup, so the next message would fail as well. */
  stop?: boolean;
}

/** Brevo sends over HTTPS. Render's free plan blocks the SMTP ports, so SMTP cannot work there. */
type Provider = 'brevo' | 'smtp' | null;

const smtp = () => ({
  host: process.env.SMTP_HOST || process.env.EMAIL_HOST || '',
  port: parseInt(process.env.SMTP_PORT || process.env.EMAIL_PORT || '587', 10),
  user: process.env.SMTP_USER || process.env.EMAIL_USER || '',
  pass: process.env.SMTP_PASS || process.env.EMAIL_PASS || '',
});

function provider(): Provider {
  if (process.env.BREVO_API_KEY) return 'brevo';
  return smtp().host && smtp().user ? 'smtp' : null;
}

/** Domains that can never receive mail (RFC 2606 and 6762). */
const DEAD_DOMAIN =
  /\.(local|test|example|invalid|localhost)$|@(example\.(com|net|org)|localhost)$/i;

export const canReceiveEmail = (address: string) => !DEAD_DOMAIN.test(address.trim());

/** Accepts "office@school.rw" or "School name <office@school.rw>". */
function sender(): { email: string; name?: string } | null {
  const value = (process.env.EMAIL_FROM || '').trim();
  const match = /^(?:"?([^"<]*)"?\s*)?<([^<>\s]+@[^<>\s]+)>$/.exec(value);
  const email = match ? match[2]! : value;
  if (!/^[^\s@]+@[^\s@]+$/.test(email) || !canReceiveEmail(email)) return null;
  return { email, name: match?.[1]?.trim() || undefined };
}

export function emailStatus(): {
  ready: boolean;
  provider: Provider;
  from: string | null;
  problem: string | null;
} {
  const from = sender()?.email ?? null;
  const active = provider();
  const problem = !active
    ? 'No email provider is set up. Add BREVO_API_KEY and EMAIL_FROM on the server.'
    : !from
      ? 'EMAIL_FROM is missing or is not a real address. Use the sender address you confirmed with your email provider.'
      : null;
  return { ready: problem === null, provider: active, from, problem };
}

/** True when an email would actually leave the server. */
export const isEmailConfigured = () => emailStatus().ready;

async function sendWithBrevo(o: EmailOptions, from: { email: string; name?: string }) {
  let res: Response;
  try {
    res = await fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      headers: {
        'api-key': process.env.BREVO_API_KEY!,
        'content-type': 'application/json',
        accept: 'application/json',
      },
      body: JSON.stringify({
        sender: { email: from.email, name: from.name ?? o.fromName },
        to: [{ email: o.to }],
        subject: o.subject,
        htmlContent: o.html,
        textContent: o.text,
      }),
      signal: AbortSignal.timeout(15_000),
    });
  } catch {
    return { sent: false, error: 'Brevo could not be reached.', stop: true };
  }
  if (res.ok) return { sent: true };

  const body = (await res.json().catch(() => null)) as { message?: unknown } | null;
  const said =
    typeof body?.message === 'string' ? ` Brevo said: ${body.message.slice(0, 200)}` : '';
  if (res.status === 401 || res.status === 403) {
    return { sent: false, error: `Brevo refused the API key.${said}`, stop: true };
  }
  if (res.status === 402 || res.status === 429) {
    return { sent: false, error: `The Brevo sending limit has been reached.${said}`, stop: true };
  }
  return {
    sent: false,
    error: `Brevo did not accept the email.${said}`,
    // A rejected sender fails for everybody; a rejected recipient only for that person.
    stop: res.status >= 500 || /sender/i.test(said),
  };
}

let transporter: Transporter | null = null;

async function sendWithSmtp(
  o: EmailOptions,
  from: { email: string; name?: string },
): Promise<EmailResult> {
  const { host, port, user, pass } = smtp();
  transporter ??= nodemailer.createTransport({
    host,
    port,
    secure: port === 465,
    // Never fall back to an unencrypted connection, except to a relay on this machine.
    requireTLS: port !== 465 && !/^(localhost|127\.)/.test(host),
    // Certificates are verified (the default). Password reset codes travel over this
    // connection, so it must not accept an impostor mail server.
    auth: { user, pass },
    pool: true,
    connectionTimeout: 10_000,
    socketTimeout: 15_000,
  });
  try {
    await transporter.sendMail({
      from: { address: from.email, name: from.name ?? o.fromName ?? '' },
      to: o.to,
      subject: o.subject,
      text: o.text,
      html: o.html,
    });
    return { sent: true };
  } catch (err) {
    const { code, message } = err as Error & { code?: string };
    if (code === 'EAUTH') {
      return {
        sent: false,
        error: 'The mail server refused the user name or password.',
        stop: true,
      };
    }
    if (code && ['ETIMEDOUT', 'ECONNECTION', 'ESOCKET', 'EDNS', 'ETLS'].includes(code)) {
      return {
        sent: false,
        error: `${host} could not be reached on port ${port}. Render's free plan blocks SMTP; use BREVO_API_KEY there.`,
        stop: true,
      };
    }
    return {
      sent: false,
      error: `The mail server did not accept the email. ${message}`.slice(0, 300),
    };
  }
}

export class EmailNotificationProvider {
  async sendEmail(options: EmailOptions): Promise<EmailResult> {
    const { ready, problem } = emailStatus();
    const from = sender();
    if (!ready || !from) return { sent: false, error: problem!, stop: true };
    if (!canReceiveEmail(options.to)) {
      return { sent: false, error: `${options.to} is not a real email address.` };
    }
    const result =
      provider() === 'brevo'
        ? await sendWithBrevo(options, from)
        : await sendWithSmtp(options, from);
    if (!result.sent) console.error('Email not sent:', result.error);
    return result;
  }
}
