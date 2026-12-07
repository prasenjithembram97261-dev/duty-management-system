import { NextResponse } from "next/server";
import { requireAdminSession, requireEmployeeSession } from "@/lib/auth";

export async function GET() {
  const adminCtx = await requireAdminSession();
  if (adminCtx) {
    return NextResponse.json({
      authenticated: true,
      type: "admin",
      admin: adminCtx.admin,
    });
  }

  const empCtx = await requireEmployeeSession();
  if (empCtx) {
    return NextResponse.json({
      authenticated: true,
      type: "employee",
      employee: empCtx.employee,
      account: {
        phone_number: empCtx.account.phone_number,
        biometric_consent: empCtx.account.biometric_consent,
      },
    });
  }

  return NextResponse.json({ authenticated: false, type: null });
}
