import { describe, expect, it } from "vitest";
import {
  buildMonthlyAttendance,
  computeAttendanceSummary,
  findOpenDutyEntryForPunchOut,
  normalizeSpNumber,
} from "@/lib/attendance";
import type { DutyEntry, LeaveRecord, OffDayRecord } from "@/types/database";

function makeDuty(overrides: Partial<DutyEntry> = {}): DutyEntry {
  return {
    id: "duty-1",
    employee_id: "emp-1",
    sp_number: "TW0924601448",
    employee_name: "Nabin Das",
    duty_date: "2026-12-01",
    shift_id: "shift-a",
    shift_code: "A",
    is_overnight: false,
    duty_in_at: "2026-12-01T00:30:00.000Z", // 06:00 AM IST
    duty_in_method: "simple_punch",
    duty_in_status: "approved",
    duty_in_remarks: null,
    duty_in_photo_path: null,
    duty_in_confidence: null,
    duty_out_at: "2026-12-01T08:30:00.000Z", // 02:00 PM IST
    duty_out_date: "2026-12-01",
    duty_out_method: "manual_sp",
    duty_out_status: "approved",
    duty_out_remarks: null,
    duty_out_photo_path: null,
    duty_out_confidence: null,
    overall_status: "approved",
    created_at: "2026-12-01T00:30:00.000Z",
    updated_at: "2026-12-01T08:30:00.000Z",
    ...overrides,
  };
}

describe("SP Number Normalization", () => {
  it("converts lowercase and spaced SP numbers to uppercase", () => {
    expect(normalizeSpNumber("  tw0924601448 ")).toBe("TW0924601448");
    expect(normalizeSpNumber("tw 0924 601448")).toBe("TW0924601448");
  });
});

describe("Overnight C-Shift Duty OUT Association", () => {
  it("associates next-day 06:05 AM Duty OUT with previous day C-Shift Duty IN", () => {
    const cShiftIn = makeDuty({
      id: "duty-c-1",
      duty_date: "2026-12-04",
      shift_code: "C",
      is_overnight: true,
      duty_in_at: "2026-12-04T16:30:00.000Z", // 10:00 PM IST on Dec 4
      duty_in_status: "pending",
      duty_out_at: null,
      duty_out_date: null,
      duty_out_status: null,
    });

    // Punch OUT at 06:05 AM IST on Dec 5 (00:35 UTC on Dec 5)
    const punchOutTime = new Date("2026-12-05T00:35:00.000Z");
    const matched = findOpenDutyEntryForPunchOut([cShiftIn], punchOutTime, "Asia/Kolkata");
    expect(matched?.id).toBe("duty-c-1");
  });

  it("blocks Duty OUT when no active open Duty IN exists", () => {
    const closedDuty = makeDuty({
      duty_date: "2026-12-05",
      duty_out_at: "2026-12-05T08:30:00.000Z",
    });
    const matched = findOpenDutyEntryForPunchOut(
      [closedDuty],
      new Date("2026-12-05T09:00:00.000Z"),
      "Asia/Kolkata"
    );
    expect(matched).toBeNull();
  });

  it("ignores rejected Duty IN when looking for open shift", () => {
    const rejectedIn = makeDuty({
      duty_date: "2026-12-05",
      duty_in_status: "rejected",
      duty_out_at: null,
    });
    const matched = findOpenDutyEntryForPunchOut(
      [rejectedIn],
      new Date("2026-12-05T09:00:00.000Z"),
      "Asia/Kolkata"
    );
    expect(matched).toBeNull();
  });
});

describe("Monthly Attendance Calendar & Summary Rules", () => {
  it("renders every calendar date of the month and separates Present, OFF, Leave, Missing Punch, and Pending", () => {
    const duties: DutyEntry[] = [
      // Dec 1: A Shift Approved Present
      makeDuty({ id: "d1", duty_date: "2026-12-01", shift_code: "A" }),
      // Dec 2: B Shift Approved Present
      makeDuty({
        id: "d2",
        duty_date: "2026-12-02",
        shift_code: "B",
        duty_in_at: "2026-12-02T08:30:00.000Z",
        duty_out_at: "2026-12-02T16:30:00.000Z",
        duty_out_date: "2026-12-02",
      }),
      // Dec 4: C Shift Overnight Approved Present (OUT on Dec 5)
      makeDuty({
        id: "d4",
        duty_date: "2026-12-04",
        shift_code: "C",
        is_overnight: true,
        duty_in_at: "2026-12-04T16:30:00.000Z",
        duty_out_at: "2026-12-05T00:30:00.000Z",
        duty_out_date: "2026-12-05",
      }),
      // Dec 5: G Shift Pending Approval (MUST NOT count in confirmed attendance!)
      makeDuty({
        id: "d5",
        duty_date: "2026-12-05",
        shift_code: "G",
        duty_in_status: "pending",
        duty_out_status: "pending",
        overall_status: "pending",
      }),
      // Dec 6: Approved Duty IN with Missing Duty OUT
      makeDuty({
        id: "d6",
        duty_date: "2026-12-06",
        shift_code: "G",
        duty_in_status: "approved",
        duty_out_at: null,
        duty_out_date: null,
        duty_out_status: null,
        overall_status: "partial",
      }),
    ];

    const offDays: OffDayRecord[] = [
      {
        id: "off-1",
        employee_id: "emp-1",
        off_date: "2026-12-03",
        reason: "Weekly OFF",
        assigned_by: null,
        created_at: "2026-12-01T00:00:00Z",
        updated_at: "2026-12-01T00:00:00Z",
      },
    ];

    const leaves: LeaveRecord[] = [
      {
        id: "lv-1",
        employee_id: "emp-1",
        leave_date: "2026-12-07",
        leave_type: "casual",
        status: "approved",
        reason: "Family work",
        approved_by: null,
        created_at: "2026-12-01T00:00:00Z",
        updated_at: "2026-12-01T00:00:00Z",
      },
    ];

    const rows = buildMonthlyAttendance({
      year: 2026,
      month: 12,
      dutyEntries: duties,
      offDays,
      leaves,
      todayDateStr: "2026-12-08",
    });

    expect(rows).toHaveLength(31);
    expect(rows[0]).toMatchObject({ day: "01", shift: "A", status: "Present" });
    expect(rows[1]).toMatchObject({ day: "02", shift: "B", status: "Present" });
    expect(rows[2]).toMatchObject({ day: "03", shift: "OFF", status: "OFF" });
    expect(rows[3]).toMatchObject({ day: "04", shift: "C", status: "Present", dutyOutNextDay: true });
    expect(rows[4]).toMatchObject({ day: "05", shift: "G", status: "Pending", hasPendingPunch: true });
    expect(rows[5]).toMatchObject({ day: "06", shift: "G", status: "Missing Punch" });
    expect(rows[6]).toMatchObject({ day: "07", shift: "LEAVE", status: "Leave" });

    const summary = computeAttendanceSummary({
      dutyEntries: duties,
      offDays,
      leaves,
      todayDateStr: "2026-12-08",
    });

    // Only Dec 1 (A), Dec 2 (B), Dec 4 (C) are fully approved! Dec 5 pending and Dec 6 partial MUST NOT count.
    expect(summary.totalDuty).toBe(3);
    expect(summary.aShiftDuty).toBe(1);
    expect(summary.bShiftDuty).toBe(1);
    expect(summary.cShiftDuty).toBe(1);
    expect(summary.gShiftDuty).toBe(0);
    expect(summary.totalOffDays).toBe(1);
    expect(summary.totalLeaveDays).toBe(1);
    expect(summary.missingPunchDays).toBe(1);
    expect(summary.pendingPunches).toBe(2);
  });
});
