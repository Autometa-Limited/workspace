import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

async function importFresh() {
  vi.resetModules();
  return import("../frappe");
}

function jsonRes(body: unknown, ok = true, status = 200) {
  return {
    ok,
    status,
    json: async () => body,
    text: async () => JSON.stringify(body),
  } as Response;
}

describe("lib/frappe", () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    process.env.FRAPPE_URL = "https://hr.test";
    process.env.FRAPPE_API_KEY = "key";
    process.env.FRAPPE_API_SECRET = "secret";
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.stubGlobal("fetch", vi.fn());
  });

  afterEach(() => {
    process.env = { ...originalEnv };
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  describe("matchPersonToFrappe (pure)", () => {
    it("matches by exact email (case insensitive)", async () => {
      const { matchPersonToFrappe } = await importFresh();
      const match = matchPersonToFrappe("Adil@X.com", "Adil Malik", [
        { companyEmail: "adil@x.com", employeeName: "Adil M" },
      ]);
      expect(match?.employeeName).toBe("Adil M");
    });

    it("falls back to first-name match when email doesn't match", async () => {
      const { matchPersonToFrappe } = await importFresh();
      const match = matchPersonToFrappe("ishmal@x", "Ishmal Khan", [
        { companyEmail: "hr@x", employeeName: "Ishmal Tariq" },
      ]);
      expect(match?.employeeName).toBe("Ishmal Tariq");
    });

    it("returns null for ambiguous short first name (<= 2 chars)", async () => {
      const { matchPersonToFrappe } = await importFresh();
      expect(
        matchPersonToFrappe(null, "Al Brown", [
          { companyEmail: "x@x", employeeName: "Al Smith" },
        ]),
      ).toBeNull();
    });

    it("returns null when both email and name are empty", async () => {
      const { matchPersonToFrappe } = await importFresh();
      expect(matchPersonToFrappe(null, "", [])).toBeNull();
    });

    it("returns null when no match found", async () => {
      const { matchPersonToFrappe } = await importFresh();
      const match = matchPersonToFrappe("nope@x", "Stranger", [
        { companyEmail: "adil@x", employeeName: "Adil M" },
      ]);
      expect(match).toBeNull();
    });
  });

  describe("getApprovedLeavesForDate", () => {
    it("fetches leaves and resolves company emails", async () => {
      vi.mocked(fetch)
        .mockResolvedValueOnce(
          jsonRes({
            data: [
              {
                employee: "EMP-1",
                employee_name: "Adil",
                leave_type: "Annual",
                from_date: "2026-04-20",
                to_date: "2026-04-22",
                half_day: 0,
              },
              {
                employee: "EMP-2",
                employee_name: "Maryam",
                leave_type: "Sick",
                from_date: "2026-04-20",
                to_date: "2026-04-20",
                half_day: 1,
              },
            ],
          }),
        )
        .mockResolvedValueOnce(
          jsonRes({
            data: [
              { name: "EMP-1", employee_name: "Adil", company_email: "adil@X" },
              { name: "EMP-2", employee_name: "Maryam", company_email: null },
            ],
          }),
        );

      const { getApprovedLeavesForDate } = await importFresh();
      const result = await getApprovedLeavesForDate("2026-04-20");

      expect(result).toEqual([
        {
          employeeName: "Adil",
          companyEmail: "adil@x",
          leaveType: "Annual",
          halfDay: false,
        },
        {
          employeeName: "Maryam",
          companyEmail: "",
          leaveType: "Sick",
          halfDay: true,
        },
      ]);
    });

    it("throws when Frappe is not configured", async () => {
      delete process.env.FRAPPE_URL;
      const { getApprovedLeavesForDate } = await importFresh();
      await expect(getApprovedLeavesForDate("2026-04-20")).rejects.toThrow(
        /not configured/,
      );
    });

    it("throws on non-OK response", async () => {
      vi.mocked(fetch).mockResolvedValueOnce(jsonRes("oops", false, 500));
      const { getApprovedLeavesForDate } = await importFresh();
      await expect(getApprovedLeavesForDate("2026-04-20")).rejects.toThrow(
        /Frappe API error \(500\)/,
      );
    });
  });

  describe("getAttendanceForDate", () => {
    it("returns attendance with email lookup", async () => {
      vi.mocked(fetch)
        .mockResolvedValueOnce(
          jsonRes({
            data: [
              {
                employee: "EMP-1",
                employee_name: "Adil",
                attendance_date: "2026-04-20",
                status: "Present",
              },
            ],
          }),
        )
        .mockResolvedValueOnce(
          jsonRes({
            data: [
              { name: "EMP-1", employee_name: "Adil", company_email: "adil@x" },
            ],
          }),
        );

      const { getAttendanceForDate } = await importFresh();
      const result = await getAttendanceForDate("2026-04-20");
      expect(result[0]).toEqual({
        employeeName: "Adil",
        companyEmail: "adil@x",
        status: "Present",
      });
    });

    it("returns empty list when no attendance + no employees", async () => {
      vi.mocked(fetch).mockResolvedValueOnce(jsonRes({ data: [] }));
      const { getAttendanceForDate } = await importFresh();
      const result = await getAttendanceForDate("2026-04-20");
      expect(result).toEqual([]);
    });
  });

  describe("checkHoliday", () => {
    it("returns isHoliday=true when date matches", async () => {
      vi.mocked(fetch).mockResolvedValueOnce(
        jsonRes({
          data: {
            holidays: [
              { holiday_date: "2026-03-23", description: "Pakistan Day" },
            ],
          },
        }),
      );
      const { checkHoliday } = await importFresh();
      expect(await checkHoliday("2026-03-23")).toEqual({
        isHoliday: true,
        holidayName: "Pakistan Day",
      });
    });

    it("returns isHoliday=false when date doesn't match", async () => {
      vi.mocked(fetch).mockResolvedValueOnce(
        jsonRes({
          data: {
            holidays: [{ holiday_date: "2026-03-23", description: "X" }],
          },
        }),
      );
      const { checkHoliday } = await importFresh();
      expect(await checkHoliday("2026-04-01")).toEqual({
        isHoliday: false,
        holidayName: null,
      });
    });

    it("swallows errors and returns isHoliday=false", async () => {
      vi.mocked(fetch).mockResolvedValueOnce(jsonRes("nope", false, 404));
      const { checkHoliday } = await importFresh();
      expect(await checkHoliday("2026-04-01")).toEqual({
        isHoliday: false,
        holidayName: null,
      });
    });
  });

  describe("getLeaveDatesForEmail", () => {
    it("returns empty set when Frappe is not configured", async () => {
      delete process.env.FRAPPE_URL;
      const { getLeaveDatesForEmail } = await importFresh();
      const dates = await getLeaveDatesForEmail(
        "a@x",
        "2026-04-01",
        "2026-04-10",
      );
      expect(dates.size).toBe(0);
    });

    it("returns empty set when email is missing", async () => {
      const { getLeaveDatesForEmail } = await importFresh();
      const dates = await getLeaveDatesForEmail("", "2026-04-01", "2026-04-10");
      expect(dates.size).toBe(0);
    });

    it("returns empty set when no leaves found", async () => {
      vi.mocked(fetch).mockResolvedValueOnce(jsonRes({ data: [] }));
      const { getLeaveDatesForEmail } = await importFresh();
      const dates = await getLeaveDatesForEmail(
        "a@x",
        "2026-04-01",
        "2026-04-10",
      );
      expect(dates.size).toBe(0);
    });

    it("expands leave date ranges and clamps to query window", async () => {
      vi.mocked(fetch)
        .mockResolvedValueOnce(
          jsonRes({
            data: [
              {
                employee: "EMP-1",
                employee_name: "Adil",
                leave_type: "Annual",
                from_date: "2026-03-30",
                to_date: "2026-04-03",
                half_day: 0,
              },
              {
                employee: "EMP-2",
                employee_name: "Maryam",
                leave_type: "Sick",
                from_date: "2026-04-05",
                to_date: "2026-04-05",
                half_day: 0,
              },
            ],
          }),
        )
        .mockResolvedValueOnce(
          jsonRes({
            data: [
              { name: "EMP-1", employee_name: "Adil", company_email: "adil@x" },
              { name: "EMP-2", employee_name: "Maryam", company_email: "m@x" },
            ],
          }),
        );

      const { getLeaveDatesForEmail } = await importFresh();
      const dates = await getLeaveDatesForEmail(
        "Adil@X",
        "2026-04-01",
        "2026-04-10",
      );

      // Should include only Adil's days, clamped to start at 2026-04-01
      expect([...dates].sort()).toEqual([
        "2026-04-01",
        "2026-04-02",
        "2026-04-03",
      ]);
    });

    it("returns empty set on error (logs and swallows)", async () => {
      vi.mocked(fetch).mockResolvedValueOnce(jsonRes("nope", false, 500));
      const { getLeaveDatesForEmail } = await importFresh();
      const dates = await getLeaveDatesForEmail(
        "a@x",
        "2026-04-01",
        "2026-04-10",
      );
      expect(dates.size).toBe(0);
    });
  });

  describe("getFrappeStandupData", () => {
    it("returns null when Frappe is not configured", async () => {
      delete process.env.FRAPPE_URL;
      const { getFrappeStandupData } = await importFresh();
      expect(await getFrappeStandupData("2026-04-20")).toBeNull();
    });

    it("returns combined data on success", async () => {
      vi.mocked(fetch)
        // leaves
        .mockResolvedValueOnce(jsonRes({ data: [] }))
        // attendance
        .mockResolvedValueOnce(jsonRes({ data: [] }))
        // holiday
        .mockResolvedValueOnce(jsonRes({ data: { holidays: [] } }));

      const { getFrappeStandupData } = await importFresh();
      const result = await getFrappeStandupData("2026-04-20");
      expect(result).not.toBeNull();
      expect(result!.leaves).toEqual([]);
      expect(result!.holiday.isHoliday).toBe(false);
    });

    it("returns null when underlying calls throw", async () => {
      vi.mocked(fetch).mockResolvedValueOnce(jsonRes("nope", false, 500));
      const { getFrappeStandupData } = await importFresh();
      const result = await getFrappeStandupData("2026-04-20");
      expect(result).toBeNull();
    });
  });
});
