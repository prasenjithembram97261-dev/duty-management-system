import { NextResponse } from "next/server";
import { z } from "zod";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { spToAuthEmail, writeAuditLog } from "@/lib/auth";
import { normalizeSpNumber } from "@/lib/attendance";
import { isValidDescriptor } from "@/lib/face-recognition";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import type { Employee } from "@/types/database";

const registerSchema = z
  .object({
    spNumber: z.string().min(4, "SP Number is required"),
    phoneNumber: z
      .string()
      .trim()
      .regex(/^\+?[0-9]{10,15}$/, "Enter a valid 10-15 digit mobile number"),
    password: z
      .string()
      .min(8, "Password must be at least 8 characters")
      .regex(/[A-Z]/, "Password must include at least one uppercase letter")
      .regex(/[a-z]/, "Password must include at least one lowercase letter")
      .regex(/[0-9]/, "Password must include at least one number"),
    confirmPassword: z.string(),
    biometricConsent: z.literal(true, {
      errorMap: () => ({ message: "Explicit biometric consent is required for face registration." }),
    }),
    faceDescriptor: z.array(z.number()),
    faceSnapshotDataUrl: z.string().optional(),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: "Password and Confirm Password do not match.",
    path: ["confirmPassword"],
  });

export async function POST(request: Request) {
  const ip = getClientIp(request);
  const rl = checkRateLimit(`register:${ip}`, 10, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: `Too many registration attempts. Retry in ${rl.retryAfterSeconds}s.` },
      { status: 429 }
    );
  }

  try {
    const body = await request.json();
    const parsed = registerSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid registration details." },
        { status: 400 }
      );
    }

    const spNumber = normalizeSpNumber(parsed.data.spNumber);
    if (!isValidDescriptor(parsed.data.faceDescriptor)) {
      return NextResponse.json(
        { error: "Valid face registration capture is required." },
        { status: 400 }
      );
    }

    const adminDb = createAdminSupabaseClient();

    // 1. Strictly verify employee exists in the official Excel master database
    const { data: employee, error: empErr } = await adminDb
      .from("employees")
      .select("*")
      .eq("sp_number", spNumber)
      .maybeSingle<Employee>();

    if (empErr || !employee) {
      return NextResponse.json(
        { error: "Unauthorized registration: SP Number does not exist in the official Employee Master Database." },
        { status: 403 }
      );
    }

    if (!employee.is_active) {
      return NextResponse.json(
        { error: "This employee profile is deactivated. Please contact your administrator." },
        { status: 403 }
      );
    }

    // 2. Prevent duplicate accounts
    const { data: existingReg } = await adminDb
      .from("employee_registrations")
      .select("id")
      .eq("employee_id", employee.id)
      .maybeSingle();

    if (existingReg) {
      return NextResponse.json(
        { error: "An account is already registered for this SP Number. Please sign in instead." },
        { status: 409 }
      );
    }

    // 3. Create Supabase Auth user (passwords hashed securely by Supabase Auth)
    const authEmail = spToAuthEmail(spNumber);
    const { data: authData, error: authError } = await adminDb.auth.admin.createUser({
      email: authEmail,
      password: parsed.data.password,
      email_confirm: true,
      user_metadata: {
        sp_number: spNumber,
        employee_id: employee.id,
        employee_name: employee.employee_name,
        role: "employee",
      },
    });

    if (authError || !authData.user) {
      return NextResponse.json(
        { error: authError?.message ?? "Failed to create employee authentication account." },
        { status: 400 }
      );
    }

    const userId = authData.user.id;
    const nowIso = new Date().toISOString();

    // 4. Optional upload of face snapshot to private buckets (biometric-private & initial profile-pictures)
    let referenceImagePath: string | null = null;
    let profilePhotoPath: string | null = null;

    if (
      parsed.data.faceSnapshotDataUrl &&
      parsed.data.faceSnapshotDataUrl.startsWith("data:image/jpeg;base64,")
    ) {
      const base64Data = parsed.data.faceSnapshotDataUrl.replace(/^data:image\/jpeg;base64,/, "");
      const imgBuffer = Buffer.from(base64Data, "base64");
      if (imgBuffer.byteLength <= 3 * 1024 * 1024) {
        const bioPath = `${userId}/reference-${Date.now()}.jpg`;
        const { error: bioUpErr } = await adminDb.storage
          .from("biometric-private")
          .upload(bioPath, imgBuffer, { contentType: "image/jpeg", upsert: true });
        if (!bioUpErr) referenceImagePath = bioPath;

        const profPath = `${userId}/avatar-${Date.now()}.jpg`;
        const { error: profUpErr } = await adminDb.storage
          .from("profile-pictures")
          .upload(profPath, imgBuffer, { contentType: "image/jpeg", upsert: true });
        if (!profUpErr) profilePhotoPath = profPath;
      }
    }

    // 5. Insert user_accounts, employee_registrations, and face_profiles
    const { error: uaErr } = await adminDb.from("user_accounts").insert({
      id: userId,
      employee_id: employee.id,
      sp_number: spNumber,
      role: "employee",
      phone_number: parsed.data.phoneNumber,
      profile_photo_path: profilePhotoPath,
      is_active: true,
      biometric_consent: true,
      biometric_consent_at: nowIso,
    } as never);

    if (uaErr) {
      await adminDb.auth.admin.deleteUser(userId);
      return NextResponse.json(
        { error: "Failed to initialize user account record." },
        { status: 500 }
      );
    }

    const { error: regErr } = await adminDb.from("employee_registrations").insert({
      employee_id: employee.id,
      user_id: userId,
      sp_number: spNumber,
      phone_number: parsed.data.phoneNumber,
      biometric_consent_given: true,
      biometric_consent_timestamp: nowIso,
      registration_status: "completed",
      registered_at: nowIso,
    } as never);

    if (regErr) {
      await adminDb.auth.admin.deleteUser(userId);
      return NextResponse.json(
        { error: "Failed to record employee registration." },
        { status: 500 }
      );
    }

    const { error: faceErr } = await adminDb.from("face_profiles").insert({
      employee_id: employee.id,
      user_id: userId,
      descriptor: parsed.data.faceDescriptor,
      template_version: "v1-face-grid-128",
      reference_image_path: referenceImagePath,
      consent_granted: true,
      consent_granted_at: nowIso,
      is_active: true,
    } as never);

    if (faceErr) {
      await adminDb.auth.admin.deleteUser(userId);
      return NextResponse.json(
        { error: "Failed to store private face profile." },
        { status: 500 }
      );
    }

    await writeAuditLog({
      actorUserId: userId,
      actorRole: "employee",
      actorName: employee.employee_name,
      action: "EMPLOYEE_REGISTERED",
      entityType: "employee_registrations",
      entityId: employee.id,
      newValues: {
        sp_number: spNumber,
        employee_name: employee.employee_name,
        designation: employee.designation,
        biometric_consent: true,
      },
      ipAddress: ip,
      userAgent: request.headers.get("user-agent"),
    });

    return NextResponse.json(
      {
        success: true,
        message: "Registration completed successfully. You can now sign in with your SP Number and password.",
        employee: {
          sp_number: employee.sp_number,
          employee_name: employee.employee_name,
          designation: employee.designation,
        },
      },
      { status: 201 }
    );
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Registration failed." },
      { status: 500 }
    );
  }
}
