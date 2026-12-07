import type {
  AttendanceSummaryStats,
  DutyEntry,
  LeaveRecord,
  MonthlyAttendanceRow,
  OffDayRecord,
  ShiftCode,
} from "@/types/database";

export const SHIFT_DEFINITIONS: Record<
  ShiftCode,
  {
    code: ShiftCode;
    name: string;
    startLabel: string;
    endLabel: string;
    startHour: number;
    endHour: number;
    isOvernight: boolean;
    color: string;
  }
> = {
  A: {
    code: "A",
    name: "A Shift",
    startLabel: "06:00 AM",
    endLabel: "02:00 PM",
    startHour: 6,
    endHour: 14,
    isOvernight: false,
    color: "#3b82f6",
  },
  B: {
    code: "B",
    name: "B Shift",
    startLabel: "02:00 PM",
    endLabel: "10:00 PM",
    startHour: 14,
    endHour: 22,
    isOvernight: false,
    color: "#8b5cf6",
  },
  C: {
    code: "C",
    name: "C Shift",
    startLabel: "10:00 PM",
    endLabel: "06:00 AM (+1d)",
    startHour: 22,
    endHour: 6,
    isOvernight: true,
    color: "#ec4899",
  },
  G: {
    code: "G",
    name: "G Shift",
    startLabel: "09:00 AM",
    endLabel: "05:00 PM",
    startHour: 9,
    endHour: 17,
    isOvernight: false,
    color: "#10b981",
  },
};

export function normalizeSpNumber(raw: string): string {
  return (raw ?? "").trim().toUpperCase().replace(/\s+/g, "");
}

export function formatTime12h(isoTimestamp: string | null | undefined, timeZone = "Asia/Kolkata"): string {
  if (!isoTimestamp) return "--";
  const d = new Date(isoTimestamp);
  if (Number.isNaN(d.getTime())) return "--";
  return new Intl.DateTimeFormat("en-US", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
    timeZone,
  }).format(d);
}

export function getDateStringInTimeZone(date: Date = new Date(), timeZone = "Asia/Kolkata"): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    timeZone,
  }).formatToParts(date);
  const year = parts.find((p) => p.type === "year")?.value ?? "2026";
  const month = parts.find((p) => p.type === "month")?.value ?? "01";
  const day = parts.find((p) => p.type === "day")?.value ?? "01";
  return `${year}-${month}-${day}`;
}

export function getPreviousDateString(dateStr: string): string {
  const [y, m, d] = dateStr.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  dt.setUTCDate(dt.getUTCDate() - 1);
  return dt.toISOString().slice(0, 10);
}

export function getDaysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

/**
 * Finds the valid open Duty IN entry for an employee attempting Duty OUT.
 * Correctly handles overnight C Shift Duty OUT occurring on the following calendar date.
 */
export function findOpenDutyEntryForPunchOut(
  entries: DutyEntry[],
  punchOutTime: Date,
  timeZone = "Asia/Kolkata"
): DutyEntry | null {
  const todayStr = getDateStringInTimeZone(punchOutTime, timeZone);
  const yesterdayStr = getPreviousDateString(todayStr);

  // Filter to non-rejected entries without an existing Duty OUT
  const openEntries = entries
    .filter((e) => e.duty_in_status !== "rejected" && e.duty_out_at === null)
    .sort((a, b) => new Date(b.duty_in_at).getTime() - new Date(a.duty_in_at).getTime());

  // 1. Check same calendar date first
  const sameDay = openEntries.find((e) => e.duty_date === todayStr);
  if (sameDay) return sameDay;

  // 2. Check previous calendar date for overnight C-shift (or any open shift within 20 hours)
  const previousDay = openEntries.find((e) => {
    if (e.duty_date !== yesterdayStr) return false;
    const elapsedHours = (punchOutTime.getTime() - new Date(e.duty_in_at).getTime()) / (1000 * 60 * 60);
    return elapsedHours >= 0 && elapsedHours <= 20 && (e.shift_code === "C" || e.is_overnight);
  });

  return previousDay ?? null;
}

/**
 * Determines whether a duty entry counts as confirmed (approved) attendance.
 * ONLY approved punches count in confirmed attendance summaries.
 */
export function isConfirmedPresentEntry(entry: DutyEntry): boolean {
  return entry.duty_in_status === "approved" && entry.duty_out_status === "approved" && entry.duty_out_at !== null;
}

export function isApprovedPartialMissingOut(entry: DutyEntry): boolean {
  return entry.duty_in_status === "approved" && (entry.duty_out_at === null || entry.duty_out_status === "rejected");
}

/**
 * Builds the complete day-by-day monthly attendance table for every calendar date of a month.
 * - Highlights OFF days, Leave days, Confirmed Present, Missing Punch, and Pending separately.
 * - Never counts unapproved punches as confirmed attendance.
 * - Properly flags overnight C Shift Duty OUT occurring on the next calendar date.
 */
export function buildMonthlyAttendance(params: {
  year: number;
  month: number; // 1-12
  dutyEntries: DutyEntry[];
  offDays: OffDayRecord[];
  leaves: LeaveRecord[];
  todayDateStr?: string;
  timeZone?: string;
}): MonthlyAttendanceRow[] {
  const { year, month, dutyEntries, offDays, leaves } = params;
  const timeZone = params.timeZone ?? "Asia/Kolkata";
  const todayStr = params.todayDateStr ?? getDateStringInTimeZone(new Date(), timeZone);
  const daysCount = getDaysInMonth(year, month);

  const offMap = new Map<string, OffDayRecord>();
  for (const o of offDays) offMap.set(o.off_date, o);

  const leaveMap = new Map<string, LeaveRecord>();
  for (const l of leaves) {
    if (l.status !== "rejected") leaveMap.set(l.leave_date, l);
  }

  // Index duty entries by duty_date (prefer non-rejected entry if multiple exist)
  const dutyMap = new Map<string, DutyEntry>();
  for (const e of dutyEntries) {
    const existing = dutyMap.get(e.duty_date);
    if (!existing || (existing.duty_in_status === "rejected" && e.duty_in_status !== "rejected")) {
      dutyMap.set(e.duty_date, e);
    }
  }

  const rows: MonthlyAttendanceRow[] = [];

  for (let d = 1; d <= daysCount; d++) {
    const dayStr = String(d).padStart(2, "0");
    const monthStr = String(month).padStart(2, "0");
    const dateStr = `${year}-${monthStr}-${dayStr}`;
    const weekday = new Intl.DateTimeFormat("en-US", { weekday: "short", timeZone: "UTC" }).format(
      new Date(Date.UTC(year, month - 1, d))
    );

    const entry = dutyMap.get(dateStr);
    const offRecord = offMap.get(dateStr);
    const leaveRecord = leaveMap.get(dateStr);

    if (entry && entry.duty_in_status !== "rejected") {
      const hasPendingIn = entry.duty_in_status === "pending";
      const hasPendingOut = entry.duty_out_at !== null && entry.duty_out_status === "pending";
      const hasPendingPunch = hasPendingIn || hasPendingOut;

      const confirmedIn = entry.duty_in_status === "approved";
      const confirmedOut = entry.duty_out_at !== null && entry.duty_out_status === "approved";
      const outNextDay = Boolean(
        entry.duty_out_date && entry.duty_out_date > entry.duty_date
      );

      let status: MonthlyAttendanceRow["status"] = "Pending";
      if (confirmedIn && confirmedOut) {
        status = "Present";
      } else if (confirmedIn && !entry.duty_out_at) {
        status = dateStr < todayStr ? "Missing Punch" : "Pending";
      } else if (confirmedIn && entry.duty_out_status === "rejected") {
        status = "Missing Punch";
      } else {
        status = "Pending";
      }

      let pendingNote: string | null = null;
      if (hasPendingIn && hasPendingOut) {
        pendingNote = "Duty IN & OUT pending approval";
      } else if (hasPendingIn) {
        pendingNote = "Duty IN pending approval";
      } else if (hasPendingOut) {
        pendingNote = "Duty OUT pending approval";
      }

      rows.push({
        day: dayStr,
        date: dateStr,
        weekday,
        shift: entry.shift_code,
        dutyIn: confirmedIn ? formatTime12h(entry.duty_in_at, timeZone) : `${formatTime12h(entry.duty_in_at, timeZone)} (Pending)`,
        dutyOut: entry.duty_out_at
          ? confirmedOut
            ? formatTime12h(entry.duty_out_at, timeZone)
            : `${formatTime12h(entry.duty_out_at, timeZone)} (Pending)`
          : "--",
        dutyOutNextDay: outNextDay,
        status,
        hasPendingPunch,
        pendingNote,
        remarks: entry.duty_out_remarks ?? entry.duty_in_remarks ?? null,
      });
      continue;
    }

    if (offRecord) {
      rows.push({
        day: dayStr,
        date: dateStr,
        weekday,
        shift: "OFF",
        dutyIn: "--",
        dutyOut: "--",
        dutyOutNextDay: false,
        status: "OFF",
        hasPendingPunch: false,
        pendingNote: null,
        remarks: offRecord.reason,
      });
      continue;
    }

    if (leaveRecord && leaveRecord.status === "approved") {
      rows.push({
        day: dayStr,
        date: dateStr,
        weekday,
        shift: "LEAVE",
        dutyIn: "--",
        dutyOut: "--",
        dutyOutNextDay: false,
        status: "Leave",
        hasPendingPunch: false,
        pendingNote: null,
        remarks: leaveRecord.reason ?? `${leaveRecord.leave_type} leave`,
      });
      continue;
    }

    if (entry && entry.duty_in_status === "rejected") {
      rows.push({
        day: dayStr,
        date: dateStr,
        weekday,
        shift: entry.shift_code,
        dutyIn: "--",
        dutyOut: "--",
        dutyOutNextDay: false,
        status: "Rejected",
        hasPendingPunch: false,
        pendingNote: null,
        remarks: entry.duty_in_remarks ?? "Punch rejected by admin",
      });
      continue;
    }

    rows.push({
      day: dayStr,
      date: dateStr,
      weekday,
      shift: "--",
      dutyIn: "--",
      dutyOut: "--",
      dutyOutNextDay: false,
      status: dateStr > todayStr ? "Upcoming" : "Absent",
      hasPendingPunch: false,
      pendingNote: null,
      remarks: null,
    });
  }

  return rows;
}

/**
 * Computes confirmed attendance summary counts for any set of entries (monthly or yearly).
 * Strictly counts ONLY fully approved duty records as confirmed duty.
 */
export function computeAttendanceSummary(params: {
  dutyEntries: DutyEntry[];
  offDays: OffDayRecord[];
  leaves: LeaveRecord[];
  todayDateStr?: string;
}): AttendanceSummaryStats {
  const todayStr = params.todayDateStr ?? getDateStringInTimeZone(new Date());
  const stats: AttendanceSummaryStats = {
    totalDuty: 0,
    aShiftDuty: 0,
    bShiftDuty: 0,
    cShiftDuty: 0,
    gShiftDuty: 0,
    totalOffDays: params.offDays.length,
    totalLeaveDays: params.leaves.filter((l) => l.status === "approved").length,
    missingPunchDays: 0,
    pendingPunches: 0,
  };

  for (const e of params.dutyEntries) {
    if (e.duty_in_status === "pending") stats.pendingPunches += 1;
    if (e.duty_out_at && e.duty_out_status === "pending") stats.pendingPunches += 1;

    if (isConfirmedPresentEntry(e)) {
      stats.totalDuty += 1;
      if (e.shift_code === "A") stats.aShiftDuty += 1;
      else if (e.shift_code === "B") stats.bShiftDuty += 1;
      else if (e.shift_code === "C") stats.cShiftDuty += 1;
      else if (e.shift_code === "G") stats.gShiftDuty += 1;
    } else if (isApprovedPartialMissingOut(e) && e.duty_date < todayStr) {
      stats.missingPunchDays += 1;
    }
  }

  return stats;
}
