import { NextResponse } from "next/server";
import { z } from "zod";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { requireAdminSession, writeAuditLog } from "@/lib/auth";
import { getDateStringInTimeZone, getDaysInMonth } from "@/lib/attendance";
import { getClientIp } from "@/lib/rate-limit";
import type { DutyEntry, Employee, Shift, ShiftCode } from "@/types/database";

const assignShiftSchema = z.object({
  employeeIds: z.array(z.string().uuid()).min(1),
  shiftId: z.string().uuid(),
  effectiveFrom: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  notes: z.string().optional(),
});

export async function GET(request: Request) {
  const session = await requireAdminSession();
  if (!session) {
    return NextResponse.json({ error: "Admin authorization required." }, { status: 403 });
  }

  const { searchParams } = new URL(request.url);
  const todayStr = getDateStringInTimeZone(new Date(), "Asia/Kolkata");
  const year = Number(searchParams.get("year") ?? todayStr.slice(0, 4)) || Number(todayStr.slice(0, 4));
  const month = Number(searchParams.get("month") ?? todayStr.slice(5, 7)) || Number(todayStr.slice(5, 7));

  const monthStr = String(month).padStart(2, "0");
  const monthStart = `${year}-${monthStr}-01`;
  const monthEnd = `${year}-${monthStr}-${String(getDaysInMonth(year, month)).padStart(2, "0")}`;
  const yearStart = `${year}-01-01`;
  const yearEnd = `${year}-12-31`;

  const adminDb = createAdminSupabaseClient();

  const [shiftsRes, empsRes, allocsRes, yearDutiesRes] = await Promise.all([
    adminDb.from("shifts").select("*").order("code"),
    adminDb.from("employees").select("id, sp_number, employee_name, designation, default_shift_id, is_active").order("sl_no"),
    adminDb
      .from("shift_allocations")
      .select("id, employee_id, shift_id, effective_from, effective_to, notes")
      .lte("effective_from", todayStr)
      .or(`effective_to.is.null,effective_to.gte.${todayStr}`)
      .order("effective_from", { ascending: false }),
    adminDb
      .from("duty_entries")
      .select("shift_code, duty_date, duty_in_status, duty_out_status, duty_out_at")
      .gte("duty_date", yearStart)
      .lte("duty_date", yearEnd),
  ]);

  const shifts = (shiftsRes.data ?? []) as Shift[];
  const shiftMap = new Map<string, Shift>();
  for (const s of shifts) shiftMap.set(s.id, s);

  const allocMap = new Map<string, { shift_id: string; effective_from: string; notes: string | null }>();
  for (const al of (allocsRes.data ?? []) as {
    employee_id: string;
    shift_id: string;
    effective_from: string;
    notes: string | null;
  }[]) {
    if (!allocMap.has(al.employee_id)) allocMap.set(al.employee_id, al);
  }

  const employees = ((empsRes.data ?? []) as Employee[]).map((emp) => {
    const al = allocMap.get(emp.id);
    const sid = al?.shift_id ?? emp.default_shift_id;
    const shift = sid ? shiftMap.get(sid) : undefined;
    return {
      id: emp.id,
      sp_number: emp.sp_number,
      employee_name: emp.employee_name,
      designation: emp.designation,
      is_active: emp.is_active,
      shift_id: sid,
      shift_code: (shift?.code ?? "G") as ShiftCode,
      effective_from: al?.effective_from ?? null,
    };
  });

  const shiftTotals: Record<
    ShiftCode,
    { assignedCount: number; monthlyApprovedDuties: number; yearlyApprovedDuties: number }
  > = {
    A: { assignedCount: 0, monthlyApprovedDuties: 0, yearlyApprovedDuties: 0 },
    B: { assignedCount: 0, monthlyApprovedDuties: 0, yearlyApprovedDuties: 0 },
    C: { assignedCount: 0, monthlyApprovedDuties: 0, yearlyApprovedDuties: 0 },
    G: { assignedCount: 0, monthlyApprovedDuties: 0, yearlyApprovedDuties: 0 },
  };

  for (const e of employees) {
    if (e.is_active) shiftTotals[e.shift_code].assignedCount += 1;
  }

  for (const d of (yearDutiesRes.data ?? []) as Pick<
    DutyEntry,
    "shift_code" | "duty_date" | "duty_in_status" | "duty_out_status" | "duty_out_at"
  >[]) {
    if (d.duty_in_status === "approved" && d.duty_out_status === "approved" && d.duty_out_at) {
      shiftTotals[d.shift_code].yearlyApprovedDuties += 1;
      if (d.duty_date >= monthStart && d.duty_date <= monthEnd) {
        shiftTotals[d.shift_code].monthlyApprovedDuties += 1;
      }
    }
  }

  return NextResponse.json({
    filter: { year, month },
    shifts,
    shiftTotals,
    employees,
  });
}

export async function POST(request: Request) {
  const session = await requireAdminSession();
  if (!session) {
    return NextResponse.json({ error: "Admin authorization required." }, { status: 403 });
  }

  try {
    const body = await request.json();
    const parsed = assignShiftSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid shift assignment." },
        { status: 400 }
      );
    }

    const adminDb = createAdminSupabaseClient();
    const { employeeIds, shiftId, effectiveFrom, notes } = parsed.data;

    const rows = employeeIds.map((empId) => ({
      employee_id: empId,
      shift_id: shiftId,
      effective_from: effectiveFrom,
      assigned_by: session.admin.id,
      notes: notes?.trim() ?? null,
    }));

    const { error: insErr } = await adminDb.from("shift_allocations").insert(rows as never);
    if (insErr) return NextResponse.json({ error: insErr.message }, { status: 500 });

    await adminDb
      .from("employees")
      .update({ default_shift_id: shiftId } as never)
      .in("id", employeeIds);

    await writeAuditLog({
      actorUserId: session.userId,
      actorRole: session.admin.admin_role,
      actorName: session.admin.full_name,
      action: "ADMIN_ASSIGNED_SHIFT",
      entityType: "shift_allocations",
      entityId: shiftId,
      newValues: { employeeIds, shiftId, effectiveFrom, notes },
      ipAddress: getClientIp(request),
    });

    return NextResponse.json({
      success: true,
      message: `Shift assigned to ${employeeIds.length} employee(s).`,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to assign shift." },
      { status: 500 }
    );
  }
}
