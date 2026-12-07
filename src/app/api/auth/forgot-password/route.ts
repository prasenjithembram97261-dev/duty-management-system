import { NextResponse } from "next/server";
import { z } from "zod";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { writeAuditLog } from "@/lib/auth";
import { normalizeSpNumber } from "@/lib/attendance";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";

const forgotSchema = z.object({
  spNumber: z.string().min(4, "SP Number is required"),
  phoneNumber: z.string().trim().min(10, "Registered phone number is required"),
});

export async function POST(request: Request) {
  const ip = getClientIp(request);
  const rl = checkRateLimit(`forgot-pwd:${ip}`, 5, 300_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: `Too many reset requests. Please try again in ${rl.retryAfterSeconds}s.` },
      { status: 429 }
    );
  }

  try {
    const body = await request.json();
    const parsed = forgotSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid request." },
        { status: 400 }
      );
    }

    const spNumber = normalizeSpNumber(parsed.data.spNumber);
    const adminDb = createAdminSupabaseClient();

    const { data: account } = await adminDb
      .from("user_accounts")
      .select("id, employee_id, sp_number, phone_number")
      .eq("sp_number", spNumber)
      .maybeSingle<{
        id: string;
        employee_id: string | null;
        sp_number: string;
        phone_number: string | null;
      }>();

    if (account && account.phone_number && account.phone_number.endsWith(parsed.data.phoneNumber.slice(-10))) {
      await writeAuditLog({
        actorUserId: account.id,
        actorRole: "employee",
        actorName: spNumber,
        action: "PASSWORD_RESET_REQUESTED",
        entityType: "user_accounts",
        entityId: account.id,
        newValues: { sp_number: spNumber, verified_phone_match: true },
        ipAddress: ip,
        userAgent: request.headers.get("user-agent"),
      });
    }

    // Generic response to prevent account enumeration
    return NextResponse.json({
      success: true,
      message:
        "If the SP Number and registered phone number match our records, a password reset request has been logged for your administrator to issue a secure reset.",
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Unable to process password reset request." },
      { status: 500 }
    );
  }
}
