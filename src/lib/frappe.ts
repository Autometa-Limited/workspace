/**
 * Frappe REST API client for fetching leave, attendance, and holiday data.
 */

const FRAPPE_URL = process.env.FRAPPE_URL;
const FRAPPE_API_KEY = process.env.FRAPPE_API_KEY;
const FRAPPE_API_SECRET = process.env.FRAPPE_API_SECRET;

interface FrappeListResponse<T> {
  data: T[];
}

interface LeaveApplication {
  employee: string;
  employee_name: string;
  leave_type: string;
  from_date: string;
  to_date: string;
  status: string;
  half_day: number;
  company_email?: string;
}

interface AttendanceRecord {
  employee: string;
  employee_name: string;
  attendance_date: string;
  status: string; // "Present", "Absent", "On Leave", "Work From Home", "Half Day"
  company_email?: string;
}

interface Holiday {
  holiday_date: string;
  description: string;
}

interface HolidayList {
  holidays: Holiday[];
}

interface Employee {
  name: string;
  employee_name: string;
  company_email: string;
  status: string;
}

export interface FrappeLeave {
  employeeName: string;
  companyEmail: string;
  leaveType: string;
  halfDay: boolean;
}

export interface FrappeAttendance {
  employeeName: string;
  companyEmail: string;
  status: string;
}

export interface FrappeHolidayInfo {
  isHoliday: boolean;
  holidayName: string | null;
}

function isConfigured(): boolean {
  return !!(FRAPPE_URL && FRAPPE_API_KEY && FRAPPE_API_SECRET);
}

/**
 * Generic GET request to Frappe REST API.
 */
async function frappeGet<T>(
  endpoint: string,
  params?: Record<string, string>,
): Promise<T> {
  if (!FRAPPE_URL || !FRAPPE_API_KEY || !FRAPPE_API_SECRET) {
    throw new Error("Frappe API not configured");
  }

  const url = new URL(`${FRAPPE_URL}/api${endpoint}`);
  if (params) {
    for (const [key, value] of Object.entries(params)) {
      url.searchParams.set(key, value);
    }
  }

  const res = await fetch(url.toString(), {
    headers: {
      Authorization: `token ${FRAPPE_API_KEY}:${FRAPPE_API_SECRET}`,
    },
  });

  if (!res.ok) {
    throw new Error(`Frappe API error (${res.status}): ${await res.text()}`);
  }

  return res.json();
}

/**
 * Fetch approved leave applications for a given date.
 */
export async function getApprovedLeavesForDate(
  date: string,
): Promise<FrappeLeave[]> {
  const response = await frappeGet<FrappeListResponse<LeaveApplication>>(
    "/resource/Leave Application",
    {
      filters: JSON.stringify([
        ["status", "=", "Approved"],
        ["from_date", "<=", date],
        ["to_date", ">=", date],
      ]),
      fields: JSON.stringify([
        "employee",
        "employee_name",
        "leave_type",
        "from_date",
        "to_date",
        "half_day",
      ]),
      limit_page_length: "100",
    },
  );

  // Fetch company_email for each employee in parallel
  const employeeIds = [...new Set(response.data.map((l) => l.employee))];
  const emailMap = await getEmployeeEmails(employeeIds);

  return response.data.map((l) => ({
    employeeName: l.employee_name,
    companyEmail: emailMap.get(l.employee) || "",
    leaveType: l.leave_type,
    halfDay: l.half_day === 1,
  }));
}

/**
 * Fetch attendance records for a given date.
 */
export async function getAttendanceForDate(
  date: string,
): Promise<FrappeAttendance[]> {
  const response = await frappeGet<FrappeListResponse<AttendanceRecord>>(
    "/resource/Attendance",
    {
      filters: JSON.stringify([["attendance_date", "=", date]]),
      fields: JSON.stringify([
        "employee",
        "employee_name",
        "attendance_date",
        "status",
      ]),
      limit_page_length: "100",
    },
  );

  const employeeIds = [...new Set(response.data.map((a) => a.employee))];
  const emailMap = await getEmployeeEmails(employeeIds);

  return response.data.map((a) => ({
    employeeName: a.employee_name,
    companyEmail: emailMap.get(a.employee) || "",
    status: a.status,
  }));
}

/**
 * Check if a given date is a holiday.
 */
export async function checkHoliday(date: string): Promise<FrappeHolidayInfo> {
  const year = new Date(date).getFullYear();
  const holidayListName = `Pakistan ${year}`;

  try {
    const response = await frappeGet<{ data: HolidayList }>(
      `/resource/Holiday List/${encodeURIComponent(holidayListName)}`,
    );

    const match = response.data.holidays.find((h) => h.holiday_date === date);
    return {
      isHoliday: !!match,
      holidayName: match?.description || null,
    };
  } catch {
    // Holiday list may not exist — not a holiday
    return { isHoliday: false, holidayName: null };
  }
}

/**
 * Fetch company emails for a list of employee IDs.
 */
async function getEmployeeEmails(
  employeeIds: string[],
): Promise<Map<string, string>> {
  if (employeeIds.length === 0) return new Map();

  const response = await frappeGet<FrappeListResponse<Employee>>(
    "/resource/Employee",
    {
      filters: JSON.stringify([["name", "in", employeeIds]]),
      fields: JSON.stringify(["name", "employee_name", "company_email"]),
      limit_page_length: "100",
    },
  );

  const map = new Map<string, string>();
  for (const emp of response.data) {
    if (emp.company_email) {
      map.set(emp.name, emp.company_email.toLowerCase());
    }
  }
  return map;
}

/**
 * Fetch approved leave dates for a person by email within a date range.
 * Returns a Set of "YYYY-MM-DD" strings covering every day the person was on leave.
 * Returns an empty set if Frappe is not configured or the call fails.
 */
export async function getLeaveDatesForEmail(
  email: string,
  startDate: string,
  endDate: string,
): Promise<Set<string>> {
  const dates = new Set<string>();
  if (!isConfigured() || !email) return dates;

  try {
    const response = await frappeGet<FrappeListResponse<LeaveApplication>>(
      "/resource/Leave Application",
      {
        filters: JSON.stringify([
          ["status", "=", "Approved"],
          ["from_date", "<=", endDate],
          ["to_date", ">=", startDate],
        ]),
        fields: JSON.stringify([
          "employee",
          "employee_name",
          "leave_type",
          "from_date",
          "to_date",
          "half_day",
        ]),
        limit_page_length: "500",
      },
    );

    if (response.data.length === 0) return dates;

    // Resolve employee emails to filter by the requested person
    const employeeIds = [...new Set(response.data.map((l) => l.employee))];
    const emailMap = await getEmployeeEmails(employeeIds);
    const targetEmail = email.toLowerCase();

    const rangeStart = new Date(startDate);
    const rangeEnd = new Date(endDate);

    for (const leave of response.data) {
      if (emailMap.get(leave.employee) !== targetEmail) continue;

      const from = new Date(leave.from_date);
      const to = new Date(leave.to_date);
      const start = from < rangeStart ? rangeStart : from;
      const end = to > rangeEnd ? rangeEnd : to;

      const cursor = new Date(start);
      while (cursor <= end) {
        dates.add(cursor.toISOString().slice(0, 10));
        cursor.setDate(cursor.getDate() + 1);
      }
    }
  } catch (err) {
    console.error("Frappe leaves fetch failed:", err);
  }

  return dates;
}

/**
 * Fetch all Frappe data needed for standup reminders.
 * Returns null if Frappe is not configured.
 */
export async function getFrappeStandupData(date: string): Promise<{
  leaves: FrappeLeave[];
  attendance: FrappeAttendance[];
  holiday: FrappeHolidayInfo;
} | null> {
  if (!isConfigured()) return null;

  try {
    const [leaves, attendance, holiday] = await Promise.all([
      getApprovedLeavesForDate(date),
      getAttendanceForDate(date),
      checkHoliday(date),
    ]);

    return { leaves, attendance, holiday };
  } catch (err) {
    console.error("Frappe API error, falling back to manual data:", err);
    return null;
  }
}

/**
 * Match an OKR person to Frappe data by email, with first-name fallback.
 */
export function matchPersonToFrappe(
  personEmail: string | null,
  personName: string,
  frappeRecords: { companyEmail: string; employeeName: string }[],
): { companyEmail: string; employeeName: string } | null {
  if (!personEmail && !personName) return null;

  // 1. Exact email match
  if (personEmail) {
    const emailLower = personEmail.toLowerCase();
    const match = frappeRecords.find((r) => r.companyEmail === emailLower);
    if (match) return match;
  }

  // 2. First name fallback (handles email mismatches like ishmal@autometa.dev vs hr@autometa.dev)
  const firstName = personName.split(/\s+/)[0]?.toLowerCase();
  if (firstName && firstName.length > 2) {
    const match = frappeRecords.find(
      (r) => r.employeeName.toLowerCase().split(/\s+/)[0] === firstName,
    );
    if (match) return match;
  }

  return null;
}
