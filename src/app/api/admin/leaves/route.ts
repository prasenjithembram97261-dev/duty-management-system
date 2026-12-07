import { NextResponse } from "next/server";
import { z } from "zod";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { requireAdminSession, writeAuditLog } from "@/lib/auth";
import { getDateStringInTimeZone, getDaysInMonth } from "@/lib/attendance";
import { getClientIp } from "@/lib/rate-limit";

const leaveSchema = z.object({
  employeeId: z.string().uuid(),
  leaveDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  leaveType: z.enum(["casual", "sick", "earned", "emergency", "unpaid", "other"]).default("casual"),
  status: z.enum(["pending", "approved", "rejected"]).default("approved"),
  reason: z.string().max(300).optional(),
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
  const start = `${year}-${monthStr}-01`;
  const end = `${year}-${monthStr}-${String(getDaysInMonth(year, month)).padStart(2, "0")}`;

  const adminDb = createAdminSupabaseClient();
  const { data, error } = await adminDb
    .from("leave_records")
    .select("*, employees(sp_number, employee_name, designation)")
    .gte("leave_date", start)
    .lte("leave_date", end)
    .order("leave_date", { ascending: false });

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  return NextResponse.json({
    filter: { year, month },
    total: data?.length ?? 0,
    records: data ?? [],
  });
}

export async function POST(request: Request) {
  const session = await requireAdminSession();
  if (!session) {
    return NextResponse.json({ error: "Admin authorization required." }, { status: 403 });
  }

  try {
    const body = await request.json();
    const parsed = leaveSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid leave data." },
        { status: 400 }
      );
    }

    const adminDb = createAdminSupabaseClient();
    const { data, error } = await adminDb
      .from("leave_records")
      .upsert(
        {
          employee_id: parsed.data.employeeId,
          leave_date: parsed.data.leaveDate,
          leave_type: parsed.data.leaveType,
          status: parsed.data.status,
          reason: parsed.data.reason?.trim() || null,
          approved_by: session.admin.id,
        } as never,
        { onConflict: "employee_id,leave_date" }
      )
      .select("*")
      .single();

    if (error) return NextResponse.json({ error: error.message }, { status: 500 });

    await writeAuditLog({
      actorUserId: session.userId,
      actorRole: session.admin.admin_role,
      actorName: session.admin.full_name,
      action: "ADMIN_UPSERTED_LEAVE",
      entityType: "leave_records",
      entityId: (data as { id?: string })?.id ?? null,
      newValues: parsed.data,
      ipAddress: getClientIp(request),
    });

    return NextResponse.json({ success: true, record: data }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to save leave record." },
      { status: 500 }
    );
  }
}

export async function DELETE(request: Request) {
  const session = await requireAdminSession();
  if (!session) {
    return NextResponse.json({ error: "Admin authorization required." }, { status: 403 });
  }

  const { searchParams } = new URL(request.url);
  const id = searchParams.get("id");
  if (!id) return NextResponse.json({ error: "Record id required." }, { status: 400 });

  const adminDb = createAdminSupabaseClient();
  const { error } = await adminDb.from("leave_records").delete().eq("id", id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  await writeAuditLog({
    actorUserId: session.userId,
    actorRole: session.admin.admin_role,
    actorName: session.admin.full_name,
    action: "ADMIN_DELETED_LEAVE",
    entityType: "leave_records",
    entityId: id,
    ipAddress: getClientIp(request),
  });

  return NextResponse.json({ success: true });
}
