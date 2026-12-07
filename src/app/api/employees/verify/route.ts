import { NextResponse } from "next/server";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { normalizeSpNumber } from "@/lib/attendance";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import type { VerifiedEmployeeResult } from "@/types/database";

export async function GET(request: Request) {
  const ip = getClientIp(request);
  const rl = checkRateLimit(`verify-sp:${ip}`, 40, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { verified: false, error: `Too many lookup requests. Try again in ${rl.retryAfterSeconds}s.` },
      { status: 429 }
    );
  }

  const { searchParams } = new URL(request.url);
  const rawSp = searchParams.get("sp") ?? "";
  const spNumber = normalizeSpNumber(rawSp);

  if (spNumber.length < 4) {
    return NextResponse.json(
      { verified: false, spNumber, error: "Please enter a valid SP Number." },
      { status: 400 }
    );
  }

  try {
    const adminDb = createAdminSupabaseClient();
    const { data, error } = await adminDb.rpc("verify_employee_sp_number", {
      p_sp_number: spNumber,
    } as never);

    if (error) {
      return NextResponse.json(
        { verified: false, error: "Verification service unavailable." },
        { status: 500 }
      );
    }

    const rows = (data ?? []) as VerifiedEmployeeResult[];
    const match = rows[0];

    if (!match) {
      return NextResponse.json({
        verified: false,
        spNumber,
        error: "SP Number not found in the official Employee Master Database.",
      });
    }

    return NextResponse.json({
      verified: true,
      employee: match,
    });
  } catch (err) {
    return NextResponse.json(
      {
        verified: false,
        error: err instanceof Error ? err.message : "Unexpected verification error.",
      },
      { status: 500 }
    );
  }
}
