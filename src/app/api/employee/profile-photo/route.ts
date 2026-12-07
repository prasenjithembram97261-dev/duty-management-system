import { NextResponse } from "next/server";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { createSignedAssetUrl, requireEmployeeSession, writeAuditLog } from "@/lib/auth";
import { getClientIp } from "@/lib/rate-limit";

const ALLOWED_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);
const MAX_BYTES = 5 * 1024 * 1024;

export async function POST(request: Request) {
  const session = await requireEmployeeSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  }

  try {
    const formData = await request.formData();
    const file = formData.get("file");
    if (!(file instanceof File)) {
      return NextResponse.json({ error: "No image file provided." }, { status: 400 });
    }

    if (!ALLOWED_TYPES.has(file.type)) {
      return NextResponse.json(
        { error: "Only JPEG, PNG, and WebP profile images are allowed." },
        { status: 400 }
      );
    }

    if (file.size > MAX_BYTES) {
      return NextResponse.json(
        { error: "Profile image must be under 5 MB." },
        { status: 400 }
      );
    }

    const ext = file.type === "image/png" ? "png" : file.type === "image/webp" ? "webp" : "jpg";
    const path = `${session.userId}/avatar-${Date.now()}.${ext}`;
    const arrayBuffer = await file.arrayBuffer();

    const adminDb = createAdminSupabaseClient();
    const { error: uploadErr } = await adminDb.storage
      .from("profile-pictures")
      .upload(path, Buffer.from(arrayBuffer), {
        contentType: file.type,
        upsert: true,
      });

    if (uploadErr) {
      return NextResponse.json({ error: uploadErr.message }, { status: 500 });
    }

    const { error: updateErr } = await adminDb
      .from("user_accounts")
      .update({ profile_photo_path: path } as never)
      .eq("id", session.userId);

    if (updateErr) {
      return NextResponse.json({ error: updateErr.message }, { status: 500 });
    }

    await writeAuditLog({
      actorUserId: session.userId,
      actorRole: "employee",
      actorName: session.employee.employee_name,
      action: "EMPLOYEE_UPDATED_PROFILE_PHOTO",
      entityType: "user_accounts",
      entityId: session.userId,
      newValues: { profile_photo_path: path },
      ipAddress: getClientIp(request),
    });

    const signedUrl = await createSignedAssetUrl("profile-pictures", path, 3600);
    return NextResponse.json({ success: true, profilePhotoUrl: signedUrl });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Upload failed." },
      { status: 500 }
    );
  }
}
