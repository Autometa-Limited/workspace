import { describe, it, expect, vi, beforeEach } from "vitest";

const sendMail = vi.fn(async () => ({ messageId: "x" }));
vi.mock("nodemailer", () => ({
  default: { createTransport: vi.fn(() => ({ sendMail })) },
}));

// SMTP must be configured before the module's getTransporter runs.
process.env.SMTP_HOST = "smtp.test";
process.env.SMTP_USER = "u@test";
process.env.SMTP_PASS = "pw";
process.env.SMTP_FROM = "from@test";

import { sendEmail, sendWorkspaceNotificationEmail } from "@/lib/email";

describe("sendEmail", () => {
  beforeEach(() => sendMail.mockClear());

  it("sends and returns true when configured", async () => {
    const ok = await sendEmail({ to: "a@b.com", subject: "S", text: "T" });
    expect(ok).toBe(true);
    expect(sendMail).toHaveBeenCalledWith(
      expect.objectContaining({ to: "a@b.com", subject: "S", from: "from@test" }),
    );
  });

  it("returns false when sendMail throws", async () => {
    sendMail.mockRejectedValueOnce(new Error("smtp down"));
    const ok = await sendEmail({ to: "a@b.com", subject: "S", text: "T" });
    expect(ok).toBe(false);
  });
});

describe("sendWorkspaceNotificationEmail", () => {
  beforeEach(() => sendMail.mockClear());

  it("builds the assignment subject and includes the page url", async () => {
    await sendWorkspaceNotificationEmail({
      event: "assignment",
      to: "a@b.com",
      assigneeName: "Sam",
      actorName: "Lee",
      pageTitle: "Q3 Plan",
      pageUrl: "https://w/x",
    });
    const arg = sendMail.mock.calls[0][0] as { subject: string; text: string; html: string };
    expect(arg.subject).toBe("Lee assigned you: Q3 Plan");
    expect(arg.text).toContain("https://w/x");
  });

  it("varies copy per event type", async () => {
    for (const [event, expected] of [
      ["mention", /mentioned you in: Q3/],
      ["comment", /comment on: Q3/],
      ["deadline_tomorrow", /Deadline tomorrow: Q3/],
      ["deadline_today", /Deadline today: Q3/],
    ] as const) {
      sendMail.mockClear();
      await sendWorkspaceNotificationEmail({
        event,
        to: "a@b.com",
        assigneeName: "Sam",
        actorName: "Lee",
        pageTitle: "Q3",
        pageUrl: "u",
      });
      const arg = sendMail.mock.calls[0][0] as { subject: string };
      expect(arg.subject).toMatch(expected);
    }
  });

  it("escapes HTML in the assignee name / title", async () => {
    await sendWorkspaceNotificationEmail({
      event: "mention",
      to: "a@b.com",
      assigneeName: "<b>x</b>",
      actorName: "Lee",
      pageTitle: "A & B <x>",
      pageUrl: "u",
    });
    const arg = sendMail.mock.calls[0][0] as { html: string };
    expect(arg.html).toContain("&lt;b&gt;x&lt;/b&gt;");
    expect(arg.html).toContain("A &amp; B &lt;x&gt;");
  });
});
