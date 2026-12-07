import { NextResponse } from "next/server";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";

export async function GET() {
  try {
    const adminDb = createAdminSupabaseClient();
    const { count, error } = await adminDb
      .from("employees")
      .select("id", { count: "exact", head: true });

    if (error) {
      return NextResponse.json(
        { status: "degraded", database: "error", message: error.message },
        { status: 503 }
      );
    }

    return NextResponse.json({
      status: "healthy",
      database: "connected",
      masterEmployeeCount: count ?? 0,
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    return NextResponse.json(
      {
        status: "unconfigured",
        message: err instanceof Error ? err.message : "Database not configured",
      },
      { status: 503 }
    );
  }
}
