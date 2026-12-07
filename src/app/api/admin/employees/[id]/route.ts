import { NextResponse } from "next/server";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { createSignedAssetUrl, requireAdminSession, writeAuditLog } from "@/lib/auth";
import { computeAttendanceSummary, getDateStringInTimeZone } from "@/lib/attendance";
import { getClientIp } from "@/lib/rate-limit";
import type {
  DutyEntry,
  Employee,
  LeaveRecord,
  OffDayRecord,
  SafetyPassRecord,
  Shift,
  UserAccount,
} from "@/types/database";

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const session = await requireAdminSession();
  if (!session) {
    return NextResponse.json({ error: "Admin authorization required." }, { status: 403 });
  }

  const { id } = await context.params;
  const adminDb = createAdminSupabaseClient();
  const year = Number(getDateStringInTimeZone(new Date(), "Asia/Kolkata").slice(0, 4));

  const [empRes, accRes, passRes, dutiesRes, offsRes, leavesRes, shiftsRes] = await Promise.all([
    adminDb.from("employees").select("*").eq("id", id).maybeSingle<Employee>(),
    adminDb.from("user_accounts").select("*").eq("employee_id", id).maybeSingle<UserAccount>(),
    adminDb.from("safety_passes").select("*").eq("employee_id", id).maybeSingle<SafetyPassRecord>(),
    adminDb
      .from("duty_entries")
      .select("*")
      .eq("employee_id", id)
      .order("duty_date", { ascending: false })
      .limit(90),
    adminDb
      .from("off_day_records")
      .select("*")
      .eq("employee_id", id)
      .gte("off_date", `${year}-01-01`)
      .order("off_date", { ascending: false }),
    adminDb
      .from("leave_records")
      .select("*")
      .eq("employee_id", id)
      .gte("leave_date", `${year}-01-01`)
      .order("leave_date", { ascending: false }),
    adminDb.from("shifts").select("*"),
  ]);

  if (!empRes.data) {
    return NextResponse.json({ error: "Employee not found." }, { status: 404 });
  }

  const [profilePhotoUrl, safetyPassUrl] = await Promise.all([
    createSignedAssetUrl("profile-pictures", accRes.data?.profile_photo_path, 3600),
    createSignedAssetUrl("safety-passes", passRes.data?.storage_path, 3600),
  ]);

  const duties = (dutiesRes.data ?? []) as DutyEntry[];
  const offs = (offsRes.data ?? []) as OffDayRecord[];
  const leaves = (leavesRes.data ?? []) as LeaveRecord[];

  const summary = computeAttendanceSummary({
    dutyEntries: duties,
    offDays: offs,
    leaves,
  });

  return NextResponse.json({
    employee: empRes.data,
    account: accRes.data,
    profilePhotoUrl,
    safetyPass: passRes.data ? { ...passRes.data, url: safetyPassUrl } : null,
    duties,
    offs,
    leaves,
    summary,
    shifts: (shiftsRes.data ?? []) as Shift[],
  });
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const session = await requireAdminSession();
  if (!session) {
    return NextResponse.json({ error: "Admin authorization required." }, { status: 403 });
  }

  const { id } = await context.params;
  const adminDb = createAdminSupabaseClient();
  const ip = getClientIp(request);

  const { data: existingEmp } = await adminDb
    .from("employees")
    .select("*")
    .eq("id", id)
    .maybeSingle<Employee>();

  if (!existingEmp) {
    return NextResponse.json({ error: "Employee not found." }, { status: 404 });
  }

  const contentType = request.headers.get("content-type") ?? "";

  // Handle multipart file uploads (profile photo or Safety Pass)
  if (contentType.includes("multipart/form-data")) {
    const formData = await request.formData();
    const uploadType = String(formData.get("uploadType") ?? "");
    const file = formData.get("file");
    if (!(file instanceof File)) {
      return NextResponse.json({ error: "No file uploaded." }, { status: 400 });
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    const ext = file.name.split(".").pop()?.toLowerCase() || "jpg";

    if (uploadType === "safety_pass") {
      const storagePath = `${existingEmp.id}/safety-pass-${Date.now()}.${ext}`;
      const { error: upErr } = await adminDb.storage
        .from("safety-passes")
        .upload(storagePath, buffer, { contentType: file.type, upsert: true });
      if (upErr) return NextResponse.json({ error: upErr.message }, { status: 500 });

      await adminDb.from("safety_passes").upsert(
        {
          employee_id: existingEmp.id,
          sp_number: existingEmp.sp_number,
          storage_path: storagePath,
          file_name: file.name,
          mime_type: file.type,
          uploaded_by: session.admin.id,
        } as never,
        { onConflict: "employee_id" }
      );

      await writeAuditLog({
        actorUserId: session.userId,
        actorRole: session.admin.admin_role,
        actorName: session.admin.full_name,
        action: "ADMIN_UPLOADED_SAFETY_PASS",
        entityType: "safety_passes",
        entityId: existingEmp.id,
        newValues: { sp_number: existingEmp.sp_number, file_name: file.name },
        ipAddress: ip,
      });

      const signedUrl = await createSignedAssetUrl("safety-passes", storagePath, 3600);
      return NextResponse.json({ success: true, safetyPassUrl: signedUrl });
    }

    if (uploadType === "profile_photo") {
      const { data: acc } = await adminDb
        .from("user_accounts")
        .select("id")
        .eq("employee_id", existingEmp.id)
        .maybeSingle<{ id: string }>();

      if (!acc) {
        return NextResponse.json(
          { error: "Employee has not registered an account yet." },
          { status: 400 }
        );
      }

      const storagePath = `${acc.id}/admin-avatar-${Date.now()}.${ext}`;
      const { error: upErr } = await adminDb.storage
        .from("profile-pictures")
        .upload(storagePath, buffer, { contentType: file.type, upsert: true });
      if (upErr) return NextResponse.json({ error: upErr.message }, { status: 500 });

      await adminDb
        .from("user_accounts")
        .update({ profile_photo_path: storagePath } as never)
        .eq("id", acc.id);

      await writeAuditLog({
        actorUserId: session.userId,
        actorRole: session.admin.admin_role,
        actorName: session.admin.full_name,
        action: "ADMIN_UPDATED_PROFILE_PHOTO",
        entityType: "user_accounts",
        entityId: acc.id,
        newValues: { sp_number: existingEmp.sp_number, storagePath },
        ipAddress: ip,
      });

      const signedUrl = await createSignedAssetUrl("profile-pictures", storagePath, 3600);
      return NextResponse.json({ success: true, profilePhotoUrl: signedUrl });
    }

    return NextResponse.json({ error: "Unsupported uploadType." }, { status: 400 });
  }

  // Handle JSON administrative updates
  const body = await request.json();
  const action = body.action as string | undefined;

  if (action === "reset_password") {
    const newPassword = String(body.newPassword ?? "");
    if (
      newPassword.length < 8 ||
      !/[A-Z]/.test(newPassword) ||
      !/[a-z]/.test(newPassword) ||
      !/[0-9]/.test(newPassword)
    ) {
      return NextResponse.json(
        {
          error:
            "New password must be at least 8 characters and include uppercase, lowercase, and a number.",
        },
        { status: 400 }
      );
    }

    const { data: acc } = await adminDb
      .from("user_accounts")
      .select("id")
      .eq("employee_id", existingEmp.id)
      .maybeSingle<{ id: string }>();

    if (!acc) {
      return NextResponse.json(
        { error: "Employee does not have a registered login account yet." },
        { status: 400 }
      );
    }

    const { error: resetErr } = await adminDb.auth.admin.updateUserById(acc.id, {
      password: newPassword,
    });
    if (resetErr) {
      return NextResponse.json({ error: resetErr.message }, { status: 500 });
    }

    await writeAuditLog({
      actorUserId: session.userId,
      actorRole: session.admin.admin_role,
      actorName: session.admin.full_name,
      action: "ADMIN_RESET_EMPLOYEE_PASSWORD",
      entityType: "user_accounts",
      entityId: acc.id,
      newValues: { sp_number: existingEmp.sp_number },
      ipAddress: ip,
    });

    return NextResponse.json({
      success: true,
      message: `Password reset securely for ${existingEmp.employee_name} (${existingEmp.sp_number}).`,
    });
  }

  if (action === "correct_duty") {
    const dutyEntryId = String(body.dutyEntryId ?? "");
    const { data: existingDuty } = await adminDb
      .from("duty_entries")
      .select("*")
      .eq("id", dutyEntryId)
      .eq("employee_id", existingEmp.id)
      .maybeSingle<DutyEntry>();

    if (!existingDuty) {
      return NextResponse.json({ error: "Duty entry not found." }, { status: 404 });
    }

    const updateFields: Record<string, unknown> = {};
    if (body.duty_in_at) updateFields.duty_in_at = body.duty_in_at;
    if (body.duty_out_at !== undefined) {
      updateFields.duty_out_at = body.duty_out_at || null;
      if (body.duty_out_at) {
        updateFields.duty_out_date = getDateStringInTimeZone(
          new Date(body.duty_out_at),
          "Asia/Kolkata"
        );
        updateFields.duty_out_status = "approved";
        updateFields.duty_out_method = existingDuty.duty_out_method ?? "admin_manual";
      }
    }
    if (body.shift_code && ["A", "B", "C", "G"].includes(body.shift_code)) {
      updateFields.shift_code = body.shift_code;
      updateFields.is_overnight = body.shift_code === "C";
    }
    if (body.approveNow) {
      updateFields.duty_in_status = "approved";
      if (updateFields.duty_out_at || existingDuty.duty_out_at) {
        updateFields.duty_out_status = "approved";
        updateFields.overall_status = "approved";
      }
    }
    if (body.remarks) {
      updateFields.duty_in_remarks = String(body.remarks);
    }

    const { error: updErr } = await adminDb
      .from("duty_entries")
      .update(updateFields as never)
      .eq("id", dutyEntryId);

    if (updErr) return NextResponse.json({ error: updErr.message }, { status: 500 });

    await writeAuditLog({
      actorUserId: session.userId,
      actorRole: session.admin.admin_role,
      actorName: session.admin.full_name,
      action: "ADMIN_CORRECTED_DUTY_TIMING",
      entityType: "duty_entries",
      entityId: dutyEntryId,
      oldValues: {
        duty_in_at: existingDuty.duty_in_at,
        duty_out_at: existingDuty.duty_out_at,
        shift_code: existingDuty.shift_code,
      },
      newValues: updateFields,
      ipAddress: ip,
    });

    return NextResponse.json({ success: true, message: "Duty entry updated successfully." });
  }

  // Standard employee profile update (name, designation, phone, shift, active state)
  const empUpdates: Record<string, unknown> = {};
  if (typeof body.employee_name === "string" && body.employee_name.trim().length > 0) {
    empUpdates.employee_name = body.employee_name.trim();
  }
  if (typeof body.designation === "string") {
    empUpdates.designation = body.designation.trim();
  }
  if (typeof body.is_active === "boolean") {
    empUpdates.is_active = body.is_active;
  }
  if (typeof body.default_shift_id === "string" && body.default_shift_id) {
    empUpdates.default_shift_id = body.default_shift_id;
  }

  if (Object.keys(empUpdates).length > 0) {
    const { error: empUpdErr } = await adminDb
      .from("employees")
      .update(empUpdates as never)
      .eq("id", existingEmp.id);
    if (empUpdErr) return NextResponse.json({ error: empUpdErr.message }, { status: 500 });
  }

  if (typeof body.default_shift_id === "string" && body.default_shift_id) {
    const todayStr = getDateStringInTimeZone(new Date(), "Asia/Kolkata");
    await adminDb.from("shift_allocations").insert({
      employee_id: existingEmp.id,
      shift_id: body.default_shift_id,
      effective_from: todayStr,
      assigned_by: session.admin.id,
      notes: "Updated via Employee Management",
    } as never);
  }

  if (typeof body.phone_number === "string" || typeof body.is_active === "boolean") {
    const accUpdates: Record<string, unknown> = {};
    if (typeof body.phone_number === "string") accUpdates.phone_number = body.phone_number.trim();
    if (typeof body.is_active === "boolean") accUpdates.is_active = body.is_active;
    await adminDb
      .from("user_accounts")
      .update(accUpdates as never)
      .eq("employee_id", existingEmp.id);
  }

  await writeAuditLog({
    actorUserId: session.userId,
    actorRole: session.admin.admin_role,
    actorName: session.admin.full_name,
    action: "ADMIN_UPDATED_EMPLOYEE",
    entityType: "employees",
    entityId: existingEmp.id,
    oldValues: {
      employee_name: existingEmp.employee_name,
      designation: existingEmp.designation,
      is_active: existingEmp.is_active,
      default_shift_id: existingEmp.default_shift_id,
    },
    newValues: { ...empUpdates, phone_number: body.phone_number },
    ipAddress: ip,
  });

  return NextResponse.json({ success: true, message: "Employee details updated." });
}
