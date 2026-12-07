import { NextResponse } from "next/server";
import { z } from "zod";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { requireEmployeeSession, writeAuditLog } from "@/lib/auth";
import { isValidDescriptor } from "@/lib/face-recognition";
import { getClientIp } from "@/lib/rate-limit";

const consentSchema = z.object({
  action: z.enum(["withdraw", "grant"]),
  faceDescriptor: z.array(z.number()).optional(),
});

export async function POST(request: Request) {
  const session = await requireEmployeeSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  }

  try {
    const body = await request.json();
    const parsed = consentSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid consent request." }, { status: 400 });
    }

    const adminDb = createAdminSupabaseClient();
    const nowIso = new Date().toISOString();

    if (parsed.data.action === "withdraw") {
      await adminDb
        .from("face_profiles")
        .update({
          consent_granted: false,
          consent_withdrawn_at: nowIso,
          is_active: false,
        } as never)
        .eq("employee_id", session.employee.id);

      await adminDb
        .from("user_accounts")
        .update({
          biometric_consent: false,
          biometric_withdrawn_at: nowIso,
        } as never)
        .eq("id", session.userId);

      await writeAuditLog({
        actorUserId: session.userId,
        actorRole: "employee",
        actorName: session.employee.employee_name,
        action: "BIOMETRIC_CONSENT_WITHDRAWN",
        entityType: "face_profiles",
        entityId: session.employee.id,
        newValues: { consent_granted: false },
        ipAddress: getClientIp(request),
      });

      return NextResponse.json({
        success: true,
        biometricConsent: false,
        message:
          "Biometric consent withdrawn. Your face profile is disabled; you may use Simple Punch (Duty IN) and Manual SP Entry (Duty OUT).",
      });
    }

    if (!isValidDescriptor(parsed.data.faceDescriptor)) {
      return NextResponse.json(
        { error: "Valid face capture required to re-enable biometric recognition." },
        { status: 400 }
      );
    }

    await adminDb.from("face_profiles").upsert(
      {
        employee_id: session.employee.id,
        user_id: session.userId,
        descriptor: parsed.data.faceDescriptor,
        consent_granted: true,
        consent_granted_at: nowIso,
        consent_withdrawn_at: null,
        is_active: true,
      } as never,
      { onConflict: "employee_id" }
    );

    await adminDb
      .from("user_accounts")
      .update({
        biometric_consent: true,
        biometric_consent_at: nowIso,
        biometric_withdrawn_at: null,
      } as never)
      .eq("id", session.userId);

    await writeAuditLog({
      actorUserId: session.userId,
      actorRole: "employee",
      actorName: session.employee.employee_name,
      action: "BIOMETRIC_CONSENT_GRANTED",
      entityType: "face_profiles",
      entityId: session.employee.id,
      newValues: { consent_granted: true },
      ipAddress: getClientIp(request),
    });

    return NextResponse.json({
      success: true,
      biometricConsent: true,
      message: "Biometric consent restored and face profile updated.",
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to update biometric consent." },
      { status: 500 }
    );
  }
}
