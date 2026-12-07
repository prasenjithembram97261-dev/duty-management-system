import "server-only";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { normalizeSpNumber } from "@/lib/attendance";
import type { AdminUser, Employee, UserAccount } from "@/types/database";

/**
 * Deterministic internal Supabase Auth email derived from an employee's unique SP Number.
 * Employees always sign in with their SP Number and Password; this mapping is internal only.
 */
export function spToAuthEmail(spNumber: string): string {
  const clean = normalizeSpNumber(spNumber).toLowerCase().replace(/[^a-z0-9]/g, "");
  return `${clean}@employee.dms.local`;
}

export interface SessionEmployeeContext {
  userId: string;
  account: UserAccount;
  employee: Employee;
}

export interface SessionAdminContext {
  userId: string;
  admin: AdminUser;
}

export async function requireEmployeeSession(): Promise<SessionEmployeeContext | null> {
  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();

  if (error || !user) return null;

  const adminDb = createAdminSupabaseClient();
  const { data: account } = await adminDb
    .from("user_accounts")
    .select("*")
    .eq("id", user.id)
    .eq("is_active", true)
    .maybeSingle<UserAccount>();

  if (!account || !account.employee_id) return null;

  const { data: employee } = await adminDb
    .from("employees")
    .select("*")
    .eq("id", account.employee_id)
    .maybeSingle<Employee>();

  if (!employee || !employee.is_active) return null;

  return {
    userId: user.id,
    account,
    employee,
  };
}

export async function requireAdminSession(): Promise<SessionAdminContext | null> {
  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();

  if (error || !user) return null;

  const adminDb = createAdminSupabaseClient();
  const { data: admin } = await adminDb
    .from("admin_users")
    .select("*")
    .eq("user_id", user.id)
    .eq("is_active", true)
    .maybeSingle<AdminUser>();

  if (!admin) return null;

  return {
    userId: user.id,
    admin,
  };
}

export async function writeAuditLog(params: {
  actorUserId?: string | null;
  actorRole: string;
  actorName?: string | null;
  action: string;
  entityType: string;
  entityId?: string | null;
  oldValues?: Record<string, unknown> | null;
  newValues?: Record<string, unknown> | null;
  ipAddress?: string | null;
  userAgent?: string | null;
}): Promise<void> {
  try {
    const adminDb = createAdminSupabaseClient();
    await adminDb.from("audit_logs").insert({
      actor_user_id: params.actorUserId ?? null,
      actor_role: params.actorRole,
      actor_name: params.actorName ?? null,
      action: params.action,
      entity_type: params.entityType,
      entity_id: params.entityId ?? null,
      old_values: params.oldValues ?? null,
      new_values: params.newValues ?? null,
      ip_address: params.ipAddress ?? null,
      user_agent: params.userAgent ?? null,
    } as never);
  } catch (err) {
    console.error("Failed to record audit log:", err);
  }
}

export async function createSignedAssetUrl(
  bucket: string,
  path: string | null | undefined,
  expiresInSeconds = 3600
): Promise<string | null> {
  if (!path) return null;
  const adminDb = createAdminSupabaseClient();
  const { data, error } = await adminDb.storage
    .from(bucket)
    .createSignedUrl(path, expiresInSeconds);
  if (error || !data?.signedUrl) return null;
  return data.signedUrl;
}
