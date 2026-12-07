import { NextResponse } from "next/server";
import { z } from "zod";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { spToAuthEmail, writeAuditLog } from "@/lib/auth";
import { normalizeSpNumber } from "@/lib/attendance";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import type { Employee, UserAccount } from "@/types/database";

const loginSchema = z.object({
  spNumber: z.string().min(4, "SP Number is required"),
  password: z.string().min(1, "Password is required"),
});

export async function POST(request: Request) {
  const ip = getClientIp(request);
  const rl = checkRateLimit(`emp-login:${ip}`, 15, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: `Too many login attempts. Please wait ${rl.retryAfterSeconds}s.` },
      { status: 429 }
    );
  }

  try {
    const body = await request.json();
    const parsed = loginSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid login credentials." },
        { status: 400 }
      );
    }

    const spNumber = normalizeSpNumber(parsed.data.spNumber);
    const email = spToAuthEmail(spNumber);

    const supabase = await createServerSupabaseClient();
    const { data, error } = await supabase.auth.signInWithPassword({
      email,
      password: parsed.data.password,
    });

    if (error || !data.user) {
      return NextResponse.json(
        { error: "Invalid SP Number or Password." },
        { status: 401 }
      );
    }

    const adminDb = createAdminSupabaseClient();
    const { data: account } = await adminDb
      .from("user_accounts")
      .select("*")
      .eq("id", data.user.id)
      .maybeSingle<UserAccount>();

    if (!account || !account.is_active || !account.employee_id) {
      await supabase.auth.signOut();
      return NextResponse.json(
        { error: "Your employee account is inactive or unauthorized. Contact Admin." },
        { status: 403 }
      );
    }

    const { data: employee } = await adminDb
      .from("employees")
      .select("*")
      .eq("id", account.employee_id)
      .maybeSingle<Employee>();

    if (!employee || !employee.is_active) {
      await supabase.auth.signOut();
      return NextResponse.json(
        { error: "Your employee profile is currently deactivated." },
        { status: 403 }
      );
    }

    await writeAuditLog({
      actorUserId: data.user.id,
      actorRole: "employee",
      actorName: employee.employee_name,
      action: "EMPLOYEE_LOGIN",
      entityType: "user_accounts",
      entityId: data.user.id,
      newValues: { sp_number: spNumber },
      ipAddress: ip,
      userAgent: request.headers.get("user-agent"),
    });

    return NextResponse.json({
      success: true,
      employee: {
        id: employee.id,
        sp_number: employee.sp_number,
        employee_name: employee.employee_name,
        designation: employee.designation,
      },
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Login failed." },
      { status: 500 }
    );
  }
}
