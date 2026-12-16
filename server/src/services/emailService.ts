import nodemailer, { type Transporter } from 'nodemailer';

export interface EmailOptions {
  to: string;
  subject: string;
  html?: string;
  text?: string;
  from?: string;
}

export interface NotificationProvider {
  sendEmail(options: EmailOptions): Promise<{ sent: boolean; messageId?: string; error?: string }>;
}

/** True when real SMTP credentials are set, so an email would actually leave the server. */
export function isEmailConfigured(): boolean {
  return Boolean(
    (process.env.SMTP_HOST || process.env.EMAIL_HOST) &&
      (process.env.SMTP_USER || process.env.EMAIL_USER),
  );
}

/**
 * Configurable email notification provider.
 * Reads SMTP settings from environment variables. If SMTP_HOST is not set,
 * falls back to a console (simulated) mode that logs the email instead of sending.
 */
export class EmailNotificationProvider implements NotificationProvider {
  private transporter: Transporter | null = null;
  private consoleMode = false;

  constructor() {
    const host = process.env.SMTP_HOST || process.env.EMAIL_HOST || '';
    const port = parseInt(process.env.SMTP_PORT || process.env.EMAIL_PORT || '587', 10);
    const user = process.env.SMTP_USER || process.env.EMAIL_USER || '';
    const pass = process.env.SMTP_PASS || process.env.EMAIL_PASS || '';

    if (host && user) {
      try {
        this.transporter = nodemailer.createTransport({
          host,
          port,
          secure: port === 465,
          // Never fall back to an unencrypted connection, except to a relay on this machine.
          requireTLS: port !== 465 && !/^(localhost|127\.)/.test(host),
          auth: user ? { user, pass } : undefined,
          // Certificates are verified (the default). Password reset codes travel over this
          // connection, so it must not accept an impostor mail server.
          connectionTimeout: 10_000,
          socketTimeout: 15_000,
        });
      } catch (e) {
        console.warn('Failed to initialize SMTP transporter:', (e as Error).message);
        this.consoleMode = true;
      }
    } else {
      this.consoleMode = true;
    }

    if (this.consoleMode) {
      console.info(
        '[Email Provider] Running in console/simulated mode. Emails will be logged, not sent.',
      );
    }
  }

  async sendEmail(
    options: EmailOptions,
  ): Promise<{ sent: boolean; messageId?: string; error?: string }> {
    const from = options.from || process.env.EMAIL_FROM || 'noreply@school-grading-system.local';
    const to = options.to;
    const subject = options.subject;

    if (this.consoleMode || !this.transporter) {
      console.log(`\n=== EMAIL (simulated) ===`);
      console.log(`From:    ${from}`);
      console.log(`To:      ${to}`);
      console.log(`Subject: ${subject}`);
      if (options.text) console.log(`Text:\n${options.text}`);
      if (options.html) console.log(`HTML:\n${options.html}`);
      console.log(`=== END EMAIL ===\n`);
      return { sent: true, messageId: `simulated-${Date.now()}` };
    }

    try {
      const info = await this.transporter.sendMail({
        from,
        to,
        subject,
        text: options.text || '',
        html: options.html || '',
      });
      return { sent: true, messageId: info.messageId };
    } catch (err) {
      const msg = (err as Error).message || 'Unknown SMTP error';
      console.error('Email send failed:', msg);
      return { sent: false, error: msg };
    }
  }
}
