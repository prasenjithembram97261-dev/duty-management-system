#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import { createClient } from "@supabase/supabase-js";

const TABLES = [
  "shifts",
  "employees",
  "admin_users",
  "user_accounts",
  "employee_registrations",
  "shift_allocations",
  "duty_entries",
  "duty_approvals",
  "off_day_records",
  "leave_records",
  "safety_passes",
  "audit_logs",
];

async function main() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) {
    console.error("Set NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY before exporting.");
    process.exit(1);
  }

  const supabase = createClient(url, serviceKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  const backup = { exportedAt: new Date().toISOString(), tables: {} };
  for (const table of TABLES) {
    const { data, error } = await supabase.from(table).select("*");
    if (error) {
      console.error(`Failed exporting ${table}:`, error.message);
      process.exit(1);
    }
    backup.tables[table] = data ?? [];
    console.log(`Exported ${table}: ${(data ?? []).length} rows`);
  }

  const outDir = path.resolve(process.cwd(), "backups");
  fs.mkdirSync(outDir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const outFile = path.join(outDir, `dms-backup-${stamp}.json`);
  fs.writeFileSync(outFile, JSON.stringify(backup, null, 2), "utf8");
  console.log(`\nBackup saved to ${outFile}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
