import nodemailer from "nodemailer";

let cachedTransporter: nodemailer.Transporter | null = null;

function getTransporter(): nodemailer.Transporter | null {
  if (cachedTransporter) return cachedTransporter;

  const host = process.env.SMTP_HOST;
  const port = Number(process.env.SMTP_PORT || 587);
  const user = process.env.SMTP_USER;
  const pass = process.env.SMTP_PASS;

  if (!host || !user || !pass) {
    console.warn("[email] SMTP not configured — skipping email send");
    return null;
  }

  cachedTransporter = nodemailer.createTransport({
    host,
    port,
    secure: port === 465,
    auth: { user, pass },
  });

  return cachedTransporter;
}

export async function sendEmail(opts: {
  to: string;
  subject: string;
  text: string;
  html?: string;
}): Promise<boolean> {
  const transporter = getTransporter();
  if (!transporter) return false;

  const from = process.env.SMTP_FROM || process.env.SMTP_USER;

  try {
    await transporter.sendMail({
      from,
      to: opts.to,
      subject: opts.subject,
      text: opts.text,
      html: opts.html,
    });
    return true;
  } catch (err) {
    console.error("[email] sendMail failed:", err);
    return false;
  }
}

export type WorkspaceEmailEvent =
  | "assignment"
  | "mention"
  | "comment"
  | "deadline_tomorrow"
  | "deadline_today";

function buildCopy(
  event: WorkspaceEmailEvent,
  actorName: string | undefined,
  pageTitle: string,
): { headline: string; subject: string; bodyLead: string } {
  switch (event) {
    case "assignment":
      return {
        headline: "You've been assigned",
        subject: `${actorName} assigned you: ${pageTitle}`,
        bodyLead: `${actorName} has assigned you to:`,
      };
    case "mention":
      return {
        headline: "You were mentioned",
        subject: `${actorName} mentioned you in: ${pageTitle}`,
        bodyLead: `${actorName} mentioned you in:`,
      };
    case "comment":
      return {
        headline: "You were mentioned in a comment",
        subject: `${actorName} mentioned you in a comment on: ${pageTitle}`,
        bodyLead: `${actorName} mentioned you in a comment on:`,
      };
    case "deadline_tomorrow":
      return {
        headline: "Deadline tomorrow",
        subject: `Deadline tomorrow: ${pageTitle}`,
        bodyLead: "This is a reminder that the deadline tomorrow is:",
      };
    case "deadline_today":
      return {
        headline: "Deadline today",
        subject: `Deadline today: ${pageTitle}`,
        bodyLead: "This is a reminder that the deadline today is:",
      };
  }
}

export async function sendWorkspaceNotificationEmail(opts: {
  event: WorkspaceEmailEvent;
  to: string;
  assigneeName: string;
  actorName?: string;
  pageTitle: string;
  pageUrl: string;
}): Promise<boolean> {
  const { event, to, assigneeName, actorName, pageTitle, pageUrl } = opts;
  const { headline, subject, bodyLead } = buildCopy(
    event,
    actorName,
    pageTitle,
  );
  const text = `Hi ${assigneeName},

${bodyLead} "${pageTitle}".

Open it: ${pageUrl}

— Autometa Workspace`;

  const html = `<!doctype html>
<html>
  <body style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; background:#f5f5f5; padding:24px; margin:0;">
    <div style="max-width:560px; margin:0 auto; background:#ffffff; border-radius:12px; padding:28px; border:1px solid #e5e5e5;">
      <p style="margin:0 0 8px; color:#6b7280; font-size:13px;">Autometa Workspace</p>
      <h1 style="margin:0 0 16px; font-size:20px; color:#111;">${headline}</h1>
      <p style="margin:0 0 20px; color:#333; font-size:15px; line-height:1.5;">
        Hi ${escapeHtml(assigneeName)},<br/><br/>
        ${escapeHtml(bodyLead)}
      </p>
      <div style="padding:14px 16px; background:#f9fafb; border-radius:8px; border:1px solid #e5e5e5; margin-bottom:24px;">
        <p style="margin:0; font-size:15px; color:#111; font-weight:600;">${escapeHtml(pageTitle)}</p>
      </div>
      <a href="${pageUrl}" style="display:inline-block; background:#111; color:#fff; padding:10px 20px; border-radius:8px; text-decoration:none; font-size:14px; font-weight:500;">Open page</a>
      <p style="margin:24px 0 0; color:#9ca3af; font-size:12px;">This is an automated notification from Autometa Workspace.</p>
    </div>
  </body>
</html>`;

  return sendEmail({ to, subject, text, html });
}

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}
