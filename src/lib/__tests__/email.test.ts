import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

const sendMailMock = vi.fn();
const createTransportMock = vi.fn(() => ({ sendMail: sendMailMock }));

vi.mock("nodemailer", () => ({
  default: { createTransport: createTransportMock },
}));

async function importEmail() {
  vi.resetModules();
  return import("../email");
}

describe("lib/email", () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    sendMailMock.mockReset();
    createTransportMock.mockClear();
    sendMailMock.mockResolvedValue({ accepted: ["x"] });

    delete process.env.SMTP_HOST;
    delete process.env.SMTP_PORT;
    delete process.env.SMTP_USER;
    delete process.env.SMTP_PASS;
    delete process.env.SMTP_FROM;

    vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    process.env = { ...originalEnv };
    vi.restoreAllMocks();
  });

  describe("sendEmail", () => {
    it("returns false and warns when SMTP env vars are missing", async () => {
      const { sendEmail } = await importEmail();

      const ok = await sendEmail({ to: "a@b.com", subject: "x", text: "y" });

      expect(ok).toBe(false);
      expect(createTransportMock).not.toHaveBeenCalled();
      expect(sendMailMock).not.toHaveBeenCalled();
    });

    it("creates a transporter and sends when SMTP is configured", async () => {
      process.env.SMTP_HOST = "smtp.test";
      process.env.SMTP_USER = "u";
      process.env.SMTP_PASS = "p";
      process.env.SMTP_FROM = "from@test";

      const { sendEmail } = await importEmail();
      const ok = await sendEmail({
        to: "to@test",
        subject: "hello",
        text: "body",
        html: "<b>body</b>",
      });

      expect(ok).toBe(true);
      expect(createTransportMock).toHaveBeenCalledWith({
        host: "smtp.test",
        port: 587,
        secure: false,
        auth: { user: "u", pass: "p" },
      });
      expect(sendMailMock).toHaveBeenCalledWith({
        from: "from@test",
        to: "to@test",
        subject: "hello",
        text: "body",
        html: "<b>body</b>",
      });
    });

    it("uses port 465 with secure=true when SMTP_PORT is 465", async () => {
      process.env.SMTP_HOST = "smtp.test";
      process.env.SMTP_PORT = "465";
      process.env.SMTP_USER = "u";
      process.env.SMTP_PASS = "p";

      const { sendEmail } = await importEmail();
      await sendEmail({ to: "a@b", subject: "s", text: "t" });

      expect(createTransportMock).toHaveBeenCalledWith(
        expect.objectContaining({ port: 465, secure: true }),
      );
    });

    it("falls back to SMTP_USER when SMTP_FROM is unset", async () => {
      process.env.SMTP_HOST = "h";
      process.env.SMTP_USER = "u@host";
      process.env.SMTP_PASS = "p";

      const { sendEmail } = await importEmail();
      await sendEmail({ to: "to@x", subject: "s", text: "t" });

      expect(sendMailMock).toHaveBeenCalledWith(
        expect.objectContaining({ from: "u@host" }),
      );
    });

    it("returns false when sendMail throws", async () => {
      process.env.SMTP_HOST = "h";
      process.env.SMTP_USER = "u";
      process.env.SMTP_PASS = "p";

      const { sendEmail } = await importEmail();
      sendMailMock.mockRejectedValueOnce(new Error("boom"));

      const ok = await sendEmail({ to: "a@b", subject: "s", text: "t" });

      expect(ok).toBe(false);
    });

    it("caches the transporter across multiple sends", async () => {
      process.env.SMTP_HOST = "h";
      process.env.SMTP_USER = "u";
      process.env.SMTP_PASS = "p";

      const { sendEmail } = await importEmail();
      await sendEmail({ to: "a@b", subject: "s", text: "t" });
      await sendEmail({ to: "c@d", subject: "s2", text: "t2" });

      expect(createTransportMock).toHaveBeenCalledTimes(1);
      expect(sendMailMock).toHaveBeenCalledTimes(2);
    });
  });

  describe("sendWorkspaceNotificationEmail", () => {
    beforeEach(() => {
      process.env.SMTP_HOST = "h";
      process.env.SMTP_USER = "u";
      process.env.SMTP_PASS = "p";
    });

    const events = [
      {
        event: "assignment" as const,
        subjectIncludes: "assigned you: My Page",
        textIncludes: "has assigned you to:",
      },
      {
        event: "mention" as const,
        subjectIncludes: "mentioned you in: My Page",
        textIncludes: "mentioned you in:",
      },
      {
        event: "comment" as const,
        subjectIncludes: "mentioned you in a comment on: My Page",
        textIncludes: "mentioned you in a comment on:",
      },
      {
        event: "deadline_tomorrow" as const,
        subjectIncludes: "Deadline tomorrow: My Page",
        textIncludes: "deadline tomorrow",
      },
      {
        event: "deadline_today" as const,
        subjectIncludes: "Deadline today: My Page",
        textIncludes: "deadline today",
      },
    ];

    for (const { event, subjectIncludes, textIncludes } of events) {
      it(`builds correct subject + body for ${event}`, async () => {
        const { sendWorkspaceNotificationEmail } = await importEmail();

        await sendWorkspaceNotificationEmail({
          event,
          to: "u@x",
          assigneeName: "Adil",
          actorName: "Maryam",
          pageTitle: "My Page",
          pageUrl: "https://x/p",
        });

        const call = sendMailMock.mock.calls[0]![0];
        expect(call.to).toBe("u@x");
        expect(call.subject).toContain(subjectIncludes);
        expect(call.text).toContain(textIncludes);
        expect(call.text).toContain("Adil");
        expect(call.text).toContain("https://x/p");
        expect(call.html).toContain("Open page");
      });
    }

    it("escapes HTML-special chars in assigneeName and pageTitle", async () => {
      const { sendWorkspaceNotificationEmail } = await importEmail();

      await sendWorkspaceNotificationEmail({
        event: "assignment",
        to: "u@x",
        assigneeName: "<script>alert(1)</script>",
        actorName: "Maryam",
        pageTitle: "Title \"with\" <tags> & 'quotes'",
        pageUrl: "https://x/p",
      });

      const html = sendMailMock.mock.calls[0]![0].html as string;
      expect(html).not.toContain("<script>alert(1)</script>");
      expect(html).toContain("&lt;script&gt;");
      expect(html).toContain("&quot;with&quot;");
      expect(html).toContain("&amp;");
      expect(html).toContain("&#39;quotes&#39;");
    });

    it("returns false when SMTP is not configured", async () => {
      delete process.env.SMTP_HOST;
      const { sendWorkspaceNotificationEmail } = await importEmail();

      const ok = await sendWorkspaceNotificationEmail({
        event: "mention",
        to: "u@x",
        assigneeName: "A",
        pageTitle: "P",
        pageUrl: "url",
      });

      expect(ok).toBe(false);
    });
  });
});
