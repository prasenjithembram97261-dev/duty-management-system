import { NextResponse } from "next/server";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { createSignedAssetUrl, requireEmployeeSession } from "@/lib/auth";
import {
  buildMonthlyAttendance,
  computeAttendanceSummary,
  getDateStringInTimeZone,
  getDaysInMonth,
} from "@/lib/attendance";
import type {
  DutyEntry,
  LeaveRecord,
  OffDayRecord,
  SafetyPassRecord,
  ShiftCode,
} from "@/types/database";

export async function GET(request: Request) {
  const session = await requireEmployeeSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized. Please sign in." }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const now = new Date();
  const todayStr = getDateStringInTimeZone(now, "Asia/Kolkata");
  const defaultYear = Number(todayStr.slice(0, 4));
  const defaultMonth = Number(todayStr.slice(5, 7));

  const year = Math.min(2100, Math.max(2020, Number(searchParams.get("year") ?? defaultYear) || defaultYear));
  const month = Math.min(12, Math.max(1, Number(searchParams.get("month") ?? defaultMonth) || defaultMonth));

  const yearStart = `${year}-01-01`;
  const yearEnd = `${year}-12-31`;
  const monthStr = String(month).padStart(2, "0");
  const monthStart = `${year}-${monthStr}-01`;
  const monthEnd = `${year}-${monthStr}-${String(getDaysInMonth(year, month)).padStart(2, "0")}`;

  const adminDb = createAdminSupabaseClient();

  const [
    dutyRes,
    offRes,
    leaveRes,
    safetyPassRes,
    shiftAllocRes,
    defaultShiftRes,
  ] = await Promise.all([
    adminDb
      .from("duty_entries")
      .select("*")
      .eq("employee_id", session.employee.id)
      .gte("duty_date", yearStart)
      .lte("duty_date", yearEnd)
      .order("duty_date", { ascending: false }),
    adminDb
      .from("off_day_records")
      .select("*")
      .eq("employee_id", session.employee.id)
      .gte("off_date", yearStart)
      .lte("off_date", yearEnd)
      .order("off_date", { ascending: false }),
    adminDb
      .from("leave_records")
      .select("*")
      .eq("employee_id", session.employee.id)
      .gte("leave_date", yearStart)
      .lte("leave_date", yearEnd)
      .order("leave_date", { ascending: false }),
    adminDb
      .from("safety_passes")
      .select("*")
      .eq("employee_id", session.employee.id)
      .maybeSingle<SafetyPassRecord>(),
    adminDb
      .from("shift_allocations")
      .select("shift_id, shifts(code, name, start_time, end_time)")
      .eq("employee_id", session.employee.id)
      .lte("effective_from", todayStr)
      .or(`effective_to.is.null,effective_to.gte.${todayStr}`)
      .order("effective_from", { ascending: false })
      .limit(1)
      .maybeSingle(),
    session.employee.default_shift_id
      ? adminDb
          .from("shifts")
          .select("code, name, start_time, end_time")
          .eq("id", session.employee.default_shift_id)
          .maybeSingle()
      : Promise.resolve({ data: null }),
  ]);

  const yearDuties = (dutyRes.data ?? []) as DutyEntry[];
  const yearOffs = (offRes.data ?? []) as OffDayRecord[];
  const yearLeaves = (leaveRes.data ?? []) as LeaveRecord[];

  const monthDuties = yearDuties.filter((d) => d.duty_date >= monthStart && d.duty_date <= monthEnd);
  const monthOffs = yearOffs.filter((o) => o.off_date >= monthStart && o.off_date <= monthEnd);
  const monthLeaves = yearLeaves.filter((l) => l.leave_date >= monthStart && l.leave_date <= monthEnd);

  const monthlyAttendance = buildMonthlyAttendance({
    year,
    month,
    dutyEntries: monthDuties,
    offDays: monthOffs,
    leaves: monthLeaves,
    todayDateStr: todayStr,
  });

  const monthlySummary = computeAttendanceSummary({
    dutyEntries: monthDuties,
    offDays: monthOffs,
    leaves: monthLeaves,
    todayDateStr: todayStr,
  });

  const yearlySummary = computeAttendanceSummary({
    dutyEntries: yearDuties,
    offDays: yearOffs,
    leaves: yearLeaves,
    todayDateStr: todayStr,
  });

  // Separate pending records list (never mixed with confirmed attendance)
  const pendingRecords = yearDuties
    .filter((d) => d.duty_in_status === "pending" || (d.duty_out_at && d.duty_out_status === "pending"))
    .slice(0, 20);

  const [profilePhotoUrl, safetyPassUrl] = await Promise.all([
    createSignedAssetUrl("profile-pictures", session.account.profile_photo_path, 3600),
    createSignedAssetUrl("safety-passes", safetyPassRes.data?.storage_path, 1800),
  ]);

  const allocShift = (shiftAllocRes.data as { shifts?: { code: ShiftCode; name: string } } | null)?.shifts;
  const fallbackShift = defaultShiftRes.data as { code: ShiftCode; name: string } | null;
  const currentShiftCode: ShiftCode = allocShift?.code ?? fallbackShift?.code ?? "G";

  return NextResponse.json({
    filter: { year, month },
    profile: {
      employeeId: session.employee.id,
      employeeName: session.employee.employee_name,
      spNumber: session.employee.sp_number,
      designation: session.employee.designation,
      phoneNumber: session.account.phone_number,
      shiftCode: currentShiftCode,
      profilePhotoUrl,
      biometricConsent: session.account.biometric_consent,
      safetyPass: safetyPassRes.data
        ? {
            url: safetyPassUrl,
            fileName: safetyPassRes.data.file_name,
            mimeType: safetyPassRes.data.mime_type,
            validFrom: safetyPassRes.data.valid_from,
            validUntil: safetyPassRes.data.valid_until,
          }
        : null,
    },
    monthlySummary,
    yearlySummary,
    monthlyAttendance,
    pendingRecords,
    recentHistory: yearDuties.slice(0, 30),
  });
}
