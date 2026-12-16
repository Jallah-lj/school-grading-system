/**
 * Plain, institutional email layout: a pine header band with a thin gold rule,
 * white body, and a simple text link. No marketing styling.
 */
export const escapeHtml = (value: string) =>
  value.replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!,
  );

const shell = (school: string, title: string, body: string) => `<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${escapeHtml(title)}</title></head>
<body style="font-family:system-ui,-apple-system,sans-serif;color:#1c1917;background:#f5f5f4;padding:24px 12px;margin:0;font-size:16px;line-height:1.5;">
  <div style="max-width:520px;margin:0 auto;background:#ffffff;border:1px solid #e7e5e4;">
    <div style="background:#20382e;color:#ffffff;padding:14px 24px;font-weight:700;">${escapeHtml(school)}</div>
    <div style="height:3px;background:#b8933d;"></div>
    <div style="padding:24px;">
      ${body}
    </div>
  </div>
</body>
</html>`;

export interface EmailContent {
  subject: string;
  html: string;
  text: string;
}

/** A short message with one button. Every value is escaped here, so callers pass plain text. */
export function noticeEmail(o: {
  school: string;
  name: string;
  subject: string;
  message: string;
  /** Full address, starting with https:// */
  link?: string;
  linkLabel?: string;
}): EmailContent {
  const label = o.linkLabel ?? 'Open';
  const footer = `You get this because you have an account at ${o.school}.`;
  return {
    subject: o.subject,
    text: [`Hello ${o.name},`, o.message, o.link ? `${label}: ${o.link}` : null, footer]
      .filter(Boolean)
      .join('\n\n'),
    html: shell(
      o.school,
      o.subject,
      `<p style="margin:0 0 16px;">Hello ${escapeHtml(o.name)},</p>
      <p style="margin:0 0 20px;">${escapeHtml(o.message).replace(/\r?\n/g, '<br>')}</p>
      ${
        o.link
          ? `<p style="margin:0 0 20px;"><a href="${escapeHtml(o.link)}" style="display:inline-block;background:#2d5442;color:#ffffff;padding:11px 20px;border-radius:4px;text-decoration:none;font-weight:600;">${escapeHtml(label)}</a></p>`
          : ''
      }
      <p style="font-size:13px;color:#57534e;margin:0;">${escapeHtml(footer)}</p>`,
    ),
  };
}

export function passwordResetEmail(
  school: string,
  name: string,
  code: string,
  minutes: number,
): EmailContent {
  const subject = `${code} is your password reset code`;
  return {
    subject,
    text: `Hello ${name},\n\nYour password reset code is ${code}\n\nIt works once and expires in ${minutes} minutes. Never share it: school staff will not ask you for it.\n\nIf you did not ask for this, ignore this email. Your password has not changed.\n\n${school}`,
    html: shell(
      school,
      'Password reset code',
      `<p style="margin-top:0;">Hello ${escapeHtml(name)},</p>
      <p>Your password reset code is:</p>
      <p style="font-size:30px;font-weight:700;letter-spacing:6px;color:#20382e;margin:16px 0;">${code}</p>
      <p>It works once and expires in ${minutes} minutes. Never share it: school staff will not ask you for it.</p>
      <p style="font-size:13px;color:#57534e;margin-bottom:0;">If you did not ask for this, ignore this email. Your password has not changed.</p>`,
    ),
  };
}
