import { NextResponse } from "next/server";
import { z } from "zod";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { requireAdminSession, writeAuditLog } from "@/lib/auth";
import { getDateStringInTimeZone, getDaysInMonth } from "@/lib/attendance";
import { getClientIp } from "@/lib/rate-limit";

const offDaySchema = z.object({
  employeeId: z.string().uuid(),
  offDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  reason: z.string().max(250).optional(),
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
    .from("off_day_records")
    .select("*, employees(sp_number, employee_name, designation)")
    .gte("off_date", start)
    .lte("off_date", end)
    .order("off_date", { ascending: false });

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
    const parsed = offDaySchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid OFF day data." },
        { status: 400 }
      );
    }

    const adminDb = createAdminSupabaseClient();
    const { data, error } = await adminDb
      .from("off_day_records")
      .upsert(
        {
          employee_id: parsed.data.employeeId,
          off_date: parsed.data.offDate,
          reason: parsed.data.reason?.trim() || "Weekly OFF",
          assigned_by: session.admin.id,
        } as never,
        { onConflict: "employee_id,off_date" }
      )
      .select("*")
      .single();

    if (error) return NextResponse.json({ error: error.message }, { status: 500 });

    await writeAuditLog({
      actorUserId: session.userId,
      actorRole: session.admin.admin_role,
      actorName: session.admin.full_name,
      action: "ADMIN_UPSERTED_OFF_DAY",
      entityType: "off_day_records",
      entityId: (data as { id?: string })?.id ?? null,
      newValues: parsed.data,
      ipAddress: getClientIp(request),
    });

    return NextResponse.json({ success: true, record: data }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to save OFF day." },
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
  const { error } = await adminDb.from("off_day_records").delete().eq("id", id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  await writeAuditLog({
    actorUserId: session.userId,
    actorRole: session.admin.admin_role,
    actorName: session.admin.full_name,
    action: "ADMIN_DELETED_OFF_DAY",
    entityType: "off_day_records",
    entityId: id,
    ipAddress: getClientIp(request),
  });

  return NextResponse.json({ success: true });
}
