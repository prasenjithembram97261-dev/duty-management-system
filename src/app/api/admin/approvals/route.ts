import { NextResponse } from "next/server";
import { z } from "zod";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { createSignedAssetUrl, requireAdminSession, writeAuditLog } from "@/lib/auth";
import { getClientIp } from "@/lib/rate-limit";
import type { DutyEntry, Employee, UserAccount } from "@/types/database";

const approvalActionSchema = z.object({
  items: z
    .array(
      z.object({
        dutyEntryId: z.string().uuid(),
        punchType: z.enum(["DUTY_IN", "DUTY_OUT"]),
      })
    )
    .min(1, "Select at least one punch record"),
  decision: z.enum(["approved", "rejected"]),
  remarks: z.string().optional(),
});

export async function GET() {
  const session = await requireAdminSession();
  if (!session) {
    return NextResponse.json({ error: "Admin authorization required." }, { status: 403 });
  }

  const adminDb = createAdminSupabaseClient();

  const [pendingEntriesRes, historyRes] = await Promise.all([
    adminDb
      .from("duty_entries")
      .select("*")
      .or("duty_in_status.eq.pending,duty_out_status.eq.pending")
      .order("updated_at", { ascending: false })
      .limit(200),
    adminDb
      .from("duty_approvals")
      .select("*, employees(employee_name, sp_number, designation), admin_users(full_name)")
      .order("reviewed_at", { ascending: false })
      .limit(100),
  ]);

  const entries = (pendingEntriesRes.data ?? []) as DutyEntry[];
  const empIds = Array.from(new Set(entries.map((e) => e.employee_id)));

  const empMap = new Map<string, Employee>();
  const photoMap = new Map<string, string | null>();

  if (empIds.length > 0) {
    const [empsRes, accountsRes] = await Promise.all([
      adminDb.from("employees").select("*").in("id", empIds),
      adminDb
        .from("user_accounts")
        .select("employee_id, profile_photo_path")
        .in("employee_id", empIds),
    ]);

    for (const e of (empsRes.data ?? []) as Employee[]) empMap.set(e.id, e);

    const accounts = (accountsRes.data ?? []) as Pick<
      UserAccount,
      "employee_id" | "profile_photo_path"
    >[];
    await Promise.all(
      accounts.map(async (a) => {
        if (a.employee_id && a.profile_photo_path) {
          const url = await createSignedAssetUrl("profile-pictures", a.profile_photo_path, 3600);
          photoMap.set(a.employee_id, url);
        }
      })
    );
  }

  // Flatten pending punches into individual DUTY_IN and DUTY_OUT approval cards
  const pendingQueue: Array<{
    key: string;
    dutyEntryId: string;
    employeeId: string;
    employeeName: string;
    spNumber: string;
    designation: string;
    shiftCode: string;
    punchType: "DUTY_IN" | "DUTY_OUT";
    punchDate: string;
    punchTime: string;
    punchMethod: string;
    status: string;
    photoUrl: string | null;
    punchPhotoUrl: string | null;
    confidence: number | null;
  }> = [];

  for (const e of entries) {
    const emp = empMap.get(e.employee_id);
    const profileUrl = photoMap.get(e.employee_id) ?? null;

    if (e.duty_in_status === "pending") {
      const punchImg = e.duty_in_photo_path
        ? await createSignedAssetUrl("punch-photos", e.duty_in_photo_path, 3600)
        : null;
      pendingQueue.push({
        key: `${e.id}:DUTY_IN`,
        dutyEntryId: e.id,
        employeeId: e.employee_id,
        employeeName: emp?.employee_name ?? e.employee_name,
        spNumber: e.sp_number,
        designation: emp?.designation ?? "",
        shiftCode: e.shift_code,
        punchType: "DUTY_IN",
        punchDate: e.duty_date,
        punchTime: e.duty_in_at,
        punchMethod: e.duty_in_method,
        status: e.duty_in_status,
        photoUrl: profileUrl,
        punchPhotoUrl: punchImg,
        confidence: e.duty_in_confidence,
      });
    }

    if (e.duty_out_at && e.duty_out_status === "pending") {
      const punchImg = e.duty_out_photo_path
        ? await createSignedAssetUrl("punch-photos", e.duty_out_photo_path, 3600)
        : null;
      pendingQueue.push({
        key: `${e.id}:DUTY_OUT`,
        dutyEntryId: e.id,
        employeeId: e.employee_id,
        employeeName: emp?.employee_name ?? e.employee_name,
        spNumber: e.sp_number,
        designation: emp?.designation ?? "",
        shiftCode: e.shift_code,
        punchType: "DUTY_OUT",
        punchDate: e.duty_out_date ?? e.duty_date,
        punchTime: e.duty_out_at,
        punchMethod: e.duty_out_method ?? "manual_sp",
        status: e.duty_out_status,
        photoUrl: profileUrl,
        punchPhotoUrl: punchImg,
        confidence: e.duty_out_confidence,
      });
    }
  }

  return NextResponse.json({
    pending: pendingQueue,
    history: historyRes.data ?? [],
  });
}

export async function POST(request: Request) {
  const session = await requireAdminSession();
  if (!session) {
    return NextResponse.json({ error: "Admin authorization required." }, { status: 403 });
  }

  if (!session.admin.permissions?.approve_duty && session.admin.admin_role !== "super_admin") {
    return NextResponse.json(
      { error: "Your admin role does not have duty approval permissions." },
      { status: 403 }
    );
  }

  try {
    const body = await request.json();
    const parsed = approvalActionSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid approval request." },
        { status: 400 }
      );
    }

    const { items, decision, remarks } = parsed.data;
    if (decision === "rejected" && (!remarks || remarks.trim().length < 2)) {
      return NextResponse.json(
        { error: "Rejection remarks are required when rejecting a duty punch." },
        { status: 400 }
      );
    }

    const adminDb = createAdminSupabaseClient();
    const results: Array<{ dutyEntryId: string; punchType: string; ok: boolean; error?: string }> = [];

    for (const item of items) {
      const { data, error } = await adminDb.rpc("process_duty_approval", {
        p_duty_entry_id: item.dutyEntryId,
        p_punch_type: item.punchType,
        p_decision: decision,
        p_remarks: remarks?.trim() ?? null,
        p_admin_id: session.admin.id,
      } as never);

      if (error) {
        results.push({
          dutyEntryId: item.dutyEntryId,
          punchType: item.punchType,
          ok: false,
          error: error.message,
        });
      } else {
        results.push({
          dutyEntryId: item.dutyEntryId,
          punchType: item.punchType,
          ok: true,
        });

        await writeAuditLog({
          actorUserId: session.userId,
          actorRole: session.admin.admin_role,
          actorName: session.admin.full_name,
          action: decision === "approved" ? "DUTY_PUNCH_APPROVED" : "DUTY_PUNCH_REJECTED",
          entityType: "duty_entries",
          entityId: item.dutyEntryId,
          newValues: {
            punch_type: item.punchType,
            decision,
            remarks: remarks?.trim() ?? null,
            rpc_result: data,
          },
          ipAddress: getClientIp(request),
          userAgent: request.headers.get("user-agent"),
        });
      }
    }

    const succeeded = results.filter((r) => r.ok).length;
    const failed = results.filter((r) => !r.ok);

    return NextResponse.json({
      success: succeeded > 0,
      processed: succeeded,
      failedCount: failed.length,
      failures: failed,
      message:
        failed.length === 0
          ? `${succeeded} punch record(s) ${decision}.`
          : `${succeeded} ${decision}, ${failed.length} failed (${failed[0]?.error}).`,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to process approval." },
      { status: 500 }
    );
  }
}
