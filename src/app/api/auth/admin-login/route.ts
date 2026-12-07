import { NextResponse } from "next/server";
import { z } from "zod";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { writeAuditLog } from "@/lib/auth";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import type { AdminUser } from "@/types/database";

const adminLoginSchema = z.object({
  email: z.string().trim().email("Enter a valid administrator email"),
  password: z.string().min(1, "Password is required"),
});

export async function POST(request: Request) {
  const ip = getClientIp(request);
  const rl = checkRateLimit(`admin-login:${ip}`, 10, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: `Too many admin login attempts. Please retry in ${rl.retryAfterSeconds}s.` },
      { status: 429 }
    );
  }

  try {
    const body = await request.json();
    const parsed = adminLoginSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid credentials." },
        { status: 400 }
      );
    }

    const supabase = await createServerSupabaseClient();
    const { data, error } = await supabase.auth.signInWithPassword({
      email: parsed.data.email.toLowerCase(),
      password: parsed.data.password,
    });

    if (error || !data.user) {
      return NextResponse.json(
        { error: "Invalid administrator email or password." },
        { status: 401 }
      );
    }

    const adminDb = createAdminSupabaseClient();
    const { data: adminRecord } = await adminDb
      .from("admin_users")
      .select("*")
      .eq("user_id", data.user.id)
      .eq("is_active", true)
      .maybeSingle<AdminUser>();

    if (!adminRecord) {
      await supabase.auth.signOut();
      return NextResponse.json(
        { error: "Access denied. This account does not have active administrator privileges." },
        { status: 403 }
      );
    }

    await adminDb
      .from("admin_users")
      .update({ last_login_at: new Date().toISOString() } as never)
      .eq("id", adminRecord.id);

    await writeAuditLog({
      actorUserId: data.user.id,
      actorRole: adminRecord.admin_role,
      actorName: adminRecord.full_name,
      action: "ADMIN_LOGIN",
      entityType: "admin_users",
      entityId: adminRecord.id,
      ipAddress: ip,
      userAgent: request.headers.get("user-agent"),
    });

    return NextResponse.json({
      success: true,
      admin: {
        id: adminRecord.id,
        full_name: adminRecord.full_name,
        email: adminRecord.email,
        admin_role: adminRecord.admin_role,
      },
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Admin login failed." },
      { status: 500 }
    );
  }
}
