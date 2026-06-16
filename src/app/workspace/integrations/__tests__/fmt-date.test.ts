import { describe, it, expect, afterAll } from "vitest";

// fmtDate is the hydration-safe date formatter from the Integrations client.
// `toLocaleDateString()` uses the runtime's locale + timezone, so the server
// (en-GB/UTC) and the browser (en-US/local) render different strings → React
// hydration mismatch. fmtDate pins locale to en-GB and timeZone to UTC so the
// output is byte-identical on every host, regardless of where it runs.
//
// We import the symbol straight from the "use client" component module. The
// formatter only touches Intl + Date (no React/Next side effects at import
// time of the exported const), so it resolves cleanly under Vitest's node env.
import { fmtDate } from "../integrations-client";

describe("fmtDate", () => {
  it("formats a known ISO timestamp to the en-GB 'DD Mon YYYY' shape", () => {
    expect(fmtDate("2026-06-17T10:00:00Z")).toBe("17 Jun 2026");
  });

  it("zero-pads the day (2-digit) and abbreviates the month", () => {
    expect(fmtDate("2026-01-05T08:00:00Z")).toBe("05 Jan 2026");
  });

  // --- Timezone independence -------------------------------------------------
  // This is the whole point of the helper. We prove it two ways.

  describe("is timezone-independent", () => {
    const ORIGINAL_TZ = process.env.TZ;
    afterAll(() => {
      process.env.TZ = ORIGINAL_TZ;
    });

    it("returns the SAME string across wildly different host timezones", () => {
      // Pin TZ before each call. fmtDate builds a fresh Intl.DateTimeFormat per
      // call WITH an explicit timeZone:"UTC" option, so the host TZ must never
      // leak into the output. Setting process.env.TZ exercises the runner's
      // notion of "local" time; the explicit UTC option should override it.
      const input = "2026-06-17T10:00:00Z";

      process.env.TZ = "America/Los_Angeles";
      const la = fmtDate(input);

      process.env.TZ = "Asia/Tokyo";
      const tokyo = fmtDate(input);

      process.env.TZ = "UTC";
      const utc = fmtDate(input);

      expect(la).toBe("17 Jun 2026");
      expect(tokyo).toBe("17 Jun 2026");
      expect(utc).toBe("17 Jun 2026");
      // The crux: identical output no matter the host timezone.
      expect(la).toBe(tokyo);
      expect(tokyo).toBe(utc);
    });

    // Day-boundary proof: this timestamp is late on the 1st in UTC but would
    // roll back to 2025-12-31 in any negative-offset zone (e.g. the Americas)
    // if local time were used. Because fmtDate pins UTC, it stays on Jan 1st.
    // This holds even if the runner caches TZ at startup — it relies only on
    // the formatter's own timeZone:"UTC" option, not on process.env.TZ.
    it("uses UTC for the date part (late-night UTC stays on the same day)", () => {
      expect(fmtDate("2026-01-01T23:30:00Z")).toBe("01 Jan 2026");
    });

    it("uses UTC for a late-night timestamp near a month/day boundary", () => {
      // 2026-06-17T23:30:00Z would become 2026-06-18 in Tokyo (UTC+9) if
      // local time were used. UTC pinning keeps it on the 17th.
      expect(fmtDate("2026-06-17T23:30:00Z")).toBe("17 Jun 2026");
    });
  });
});
