import { NextResponse } from "next/server";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { requireAdminSession } from "@/lib/auth";
import { getDateStringInTimeZone } from "@/lib/attendance";
import type { Employee, Shift, ShiftCode } from "@/types/database";

export async function GET(request: Request) {
  const session = await requireAdminSession();
  if (!session) {
    return NextResponse.json({ error: "Admin authorization required." }, { status: 403 });
  }

  const { searchParams } = new URL(request.url);
  const q = (searchParams.get("q") ?? "").trim().toLowerCase();
  const shiftFilter = (searchParams.get("shift") ?? "ALL").toUpperCase();
  const statusFilter = (searchParams.get("status") ?? "ALL").toUpperCase();

  const adminDb = createAdminSupabaseClient();
  const todayStr = getDateStringInTimeZone(new Date(), "Asia/Kolkata");

  const [empsRes, shiftsRes, accountsRes, allocsRes, safetyPassesRes] = await Promise.all([
    adminDb.from("employees").select("*").order("sl_no", { ascending: true }),
    adminDb.from("shifts").select("*"),
    adminDb
      .from("user_accounts")
      .select("id, employee_id, phone_number, profile_photo_path, is_active, biometric_consent"),
    adminDb
      .from("shift_allocations")
      .select("employee_id, shift_id, effective_from")
      .lte("effective_from", todayStr)
      .or(`effective_to.is.null,effective_to.gte.${todayStr}`)
      .order("effective_from", { ascending: false }),
    adminDb.from("safety_passes").select("employee_id, storage_path, file_name"),
  ]);

  const shifts = (shiftsRes.data ?? []) as Shift[];
  const shiftMap = new Map<string, Shift>();
  for (const s of shifts) shiftMap.set(s.id, s);

  const accountMap = new Map<
    string,
    {
      id: string;
      phone_number: string | null;
      profile_photo_path: string | null;
      is_active: boolean;
      biometric_consent: boolean;
    }
  >();
  for (const a of (accountsRes.data ?? []) as {
    id: string;
    employee_id: string | null;
    phone_number: string | null;
    profile_photo_path: string | null;
    is_active: boolean;
    biometric_consent: boolean;
  }[]) {
    if (a.employee_id) accountMap.set(a.employee_id, a);
  }

  const allocMap = new Map<string, string>();
  for (const al of (allocsRes.data ?? []) as { employee_id: string; shift_id: string }[]) {
    if (!allocMap.has(al.employee_id)) allocMap.set(al.employee_id, al.shift_id);
  }

  const spPassSet = new Set<string>(
    ((safetyPassesRes.data ?? []) as { employee_id: string }[]).map((p) => p.employee_id)
  );

  const employees = ((empsRes.data ?? []) as Employee[]).map((emp) => {
    const acc = accountMap.get(emp.id);
    const activeShiftId = allocMap.get(emp.id) ?? emp.default_shift_id;
    const shift = activeShiftId ? shiftMap.get(activeShiftId) : undefined;
    const shiftCode: ShiftCode = shift?.code ?? "G";

    return {
      id: emp.id,
      sl_no: emp.sl_no,
      sp_number: emp.sp_number,
      employee_name: emp.employee_name,
      designation: emp.designation,
      is_active: emp.is_active,
      shift_code: shiftCode,
      shift_id: activeShiftId,
      is_registered: Boolean(acc),
      user_id: acc?.id ?? null,
      phone_number: acc?.phone_number ?? null,
      biometric_consent: acc?.biometric_consent ?? false,
      has_safety_pass: spPassSet.has(emp.id),
    };
  });

  const filtered = employees.filter((e) => {
    if (q) {
      const hay = `${e.employee_name} ${e.sp_number} ${e.designation} ${e.phone_number ?? ""}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    if (shiftFilter !== "ALL" && e.shift_code !== shiftFilter) return false;
    if (statusFilter === "REGISTERED" && !e.is_registered) return false;
    if (statusFilter === "UNREGISTERED" && e.is_registered) return false;
    if (statusFilter === "ACTIVE" && !e.is_active) return false;
    if (statusFilter === "INACTIVE" && e.is_active) return false;
    return true;
  });

  return NextResponse.json({
    total: employees.length,
    filteredCount: filtered.length,
    shifts,
    employees: filtered,
  });
}
