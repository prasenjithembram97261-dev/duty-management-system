import { NextResponse } from "next/server";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { requireAdminSession } from "@/lib/auth";
import { getDateStringInTimeZone } from "@/lib/attendance";
import type { DutyEntry, Shift, ShiftCode } from "@/types/database";

export async function GET() {
  const session = await requireAdminSession();
  if (!session) {
    return NextResponse.json({ error: "Admin authorization required." }, { status: 403 });
  }

  const adminDb = createAdminSupabaseClient();
  const todayStr = getDateStringInTimeZone(new Date(), "Asia/Kolkata");

  // Compute 7-day window for trend chart
  const trendDates: string[] = [];
  for (let i = 6; i >= 0; i--) {
    const dt = new Date();
    dt.setDate(dt.getDate() - i);
    trendDates.push(getDateStringInTimeZone(dt, "Asia/Kolkata"));
  }
  const sevenDaysAgo = trendDates[0];

  const [
    totalMasterRes,
    registeredRes,
    shiftsRes,
    employeesRes,
    allocsRes,
    recentDutiesRes,
    pendingInRes,
    pendingOutRes,
    todayOffsRes,
    todayLeavesRes,
    recentOffsRes,
    recentLeavesRes,
  ] = await Promise.all([
    adminDb.from("employees").select("id", { count: "exact", head: true }),
    adminDb
      .from("employee_registrations")
      .select("id", { count: "exact", head: true })
      .eq("registration_status", "completed"),
    adminDb.from("shifts").select("*"),
    adminDb.from("employees").select("id, default_shift_id, is_active"),
    adminDb
      .from("shift_allocations")
      .select("employee_id, shift_id, effective_from")
      .lte("effective_from", todayStr)
      .or(`effective_to.is.null,effective_to.gte.${todayStr}`)
      .order("effective_from", { ascending: false }),
    adminDb
      .from("duty_entries")
      .select("*")
      .gte("duty_date", sevenDaysAgo)
      .lte("duty_date", todayStr),
    adminDb
      .from("duty_entries")
      .select("id", { count: "exact", head: true })
      .eq("duty_in_status", "pending"),
    adminDb
      .from("duty_entries")
      .select("id", { count: "exact", head: true })
      .not("duty_out_at", "is", null)
      .eq("duty_out_status", "pending"),
    adminDb
      .from("off_day_records")
      .select("id", { count: "exact", head: true })
      .eq("off_date", todayStr),
    adminDb
      .from("leave_records")
      .select("id", { count: "exact", head: true })
      .eq("leave_date", todayStr)
      .eq("status", "approved"),
    adminDb
      .from("off_day_records")
      .select("off_date")
      .gte("off_date", sevenDaysAgo)
      .lte("off_date", todayStr),
    adminDb
      .from("leave_records")
      .select("leave_date")
      .eq("status", "approved")
      .gte("leave_date", sevenDaysAgo)
      .lte("leave_date", todayStr),
  ]);

  const shifts = (shiftsRes.data ?? []) as Shift[];
  const shiftIdToCode = new Map<string, ShiftCode>();
  for (const s of shifts) shiftIdToCode.set(s.id, s.code);

  // Latest active allocation per employee
  const activeAllocByEmp = new Map<string, string>();
  for (const a of (allocsRes.data ?? []) as { employee_id: string; shift_id: string }[]) {
    if (!activeAllocByEmp.has(a.employee_id)) {
      activeAllocByEmp.set(a.employee_id, a.shift_id);
    }
  }

  const shiftCounts: Record<ShiftCode, number> = { A: 0, B: 0, C: 0, G: 0 };
  for (const emp of (employeesRes.data ?? []) as {
    id: string;
    default_shift_id: string | null;
    is_active: boolean;
  }[]) {
    if (!emp.is_active) continue;
    const sid = activeAllocByEmp.get(emp.id) ?? emp.default_shift_id;
    const code = (sid ? shiftIdToCode.get(sid) : null) ?? "G";
    shiftCounts[code] += 1;
  }

  const recentDuties = (recentDutiesRes.data ?? []) as DutyEntry[];
  const presentToday = recentDuties.filter(
    (d) => d.duty_date === todayStr && d.duty_in_status === "approved"
  ).length;

  const pendingApprovalsCount = (pendingInRes.count ?? 0) + (pendingOutRes.count ?? 0);

  const offByDate = new Map<string, number>();
  for (const o of (recentOffsRes.data ?? []) as { off_date: string }[]) {
    offByDate.set(o.off_date, (offByDate.get(o.off_date) ?? 0) + 1);
  }
  const leaveByDate = new Map<string, number>();
  for (const l of (recentLeavesRes.data ?? []) as { leave_date: string }[]) {
    leaveByDate.set(l.leave_date, (leaveByDate.get(l.leave_date) ?? 0) + 1);
  }

  const dailyTrend = trendDates.map((date) => {
    const dayDuties = recentDuties.filter((d) => d.duty_date === date);
    return {
      date: date.slice(5),
      present: dayDuties.filter((d) => d.duty_in_status === "approved").length,
      pending: dayDuties.filter(
        (d) => d.duty_in_status === "pending" || d.duty_out_status === "pending"
      ).length,
      off: offByDate.get(date) ?? 0,
      leave: leaveByDate.get(date) ?? 0,
    };
  });

  const shiftDistribution = (["A", "B", "C", "G"] as ShiftCode[]).map((code) => ({
    shift: `${code} Shift`,
    code,
    employees: shiftCounts[code],
    presentToday: recentDuties.filter(
      (d) => d.duty_date === todayStr && d.shift_code === code && d.duty_in_status === "approved"
    ).length,
  }));

  return NextResponse.json({
    today: todayStr,
    admin: {
      fullName: session.admin.full_name,
      email: session.admin.email,
      role: session.admin.admin_role,
    },
    kpis: {
      totalMasterEmployees: totalMasterRes.count ?? 0,
      totalRegisteredEmployees: registeredRes.count ?? 0,
      totalPresentToday: presentToday,
      totalOffToday: todayOffsRes.count ?? 0,
      totalLeaveToday: todayLeavesRes.count ?? 0,
      pendingDutyApprovals: pendingApprovalsCount,
      aShiftEmployees: shiftCounts.A,
      bShiftEmployees: shiftCounts.B,
      cShiftEmployees: shiftCounts.C,
      gShiftEmployees: shiftCounts.G,
    },
    charts: {
      dailyTrend,
      shiftDistribution,
    },
  });
}
