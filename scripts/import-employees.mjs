#!/usr/bin/env node
import path from "node:path";
import fs from "node:fs";
import XLSX from "xlsx";
import { createClient } from "@supabase/supabase-js";

const EXCEL_PATH =
  process.argv[2] || path.resolve(process.cwd(), "data", "EMP master list.xlsx");

function normalizeSp(val) {
  return String(val ?? "").trim().toUpperCase().replace(/\s+/g, "");
}

async function main() {
  if (!fs.existsSync(EXCEL_PATH)) {
    console.error(`ERROR: Excel file not found at ${EXCEL_PATH}`);
    process.exit(1);
  }

  const workbook = XLSX.readFile(EXCEL_PATH);
  const firstSheet = workbook.SheetNames[0];
  const rows = XLSX.utils.sheet_to_json(workbook.Sheets[firstSheet], { defval: "" });

  const seen = new Set();
  const validRecords = [];
  const duplicates = [];
  const invalid = [];

  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    const slNoRaw = r["SL No"] ?? r["SL NO"] ?? r["Sl No"] ?? r["sl_no"] ?? "";
    const spNumber = normalizeSp(
      r["SAFETYPASSNO"] ?? r["SP No"] ?? r["SP Number"] ?? r["sp_number"] ?? ""
    );
    const empName = String(
      r["EMPNAME"] ?? r["Employee Name"] ?? r["Name"] ?? r["employee_name"] ?? ""
    ).trim();
    const designation = String(r["Designation"] ?? r["DESIGNATION"] ?? r["designation"] ?? "").trim();

    if (!spNumber && !empName) continue;

    if (!spNumber || !empName) {
      invalid.push({ row: i + 2, spNumber, empName, designation });
      continue;
    }

    if (seen.has(spNumber)) {
      duplicates.push({ row: i + 2, spNumber, empName });
      continue;
    }

    seen.add(spNumber);
    const parsedSl = Number.parseInt(String(slNoRaw), 10);
    validRecords.push({
      sl_no: Number.isFinite(parsedSl) ? parsedSl : null,
      sp_number: spNumber,
      employee_name: empName,
      designation,
      source_file: path.basename(EXCEL_PATH),
    });
  }

  console.log("=== EMPLOYEE MASTER EXCEL VALIDATION SUMMARY ===");
  console.log(`Source file      : ${EXCEL_PATH}`);
  console.log(`Sheet name       : ${firstSheet}`);
  console.log(`Total raw rows   : ${rows.length}`);
  console.log(`Valid unique     : ${validRecords.length}`);
  console.log(`Duplicates found : ${duplicates.length}`);
  console.log(`Invalid rows     : ${invalid.length}`);

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!supabaseUrl || !serviceKey) {
    console.log("\nDry-run complete (set NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY to upsert into Supabase).");
    return;
  }

  const supabase = createClient(supabaseUrl, serviceKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  const { data: gShift } = await supabase
    .from("shifts")
    .select("id")
    .eq("code", "G")
    .maybeSingle();

  const payload = validRecords.map((rec) => ({
    ...rec,
    default_shift_id: gShift?.id ?? null,
  }));

  const chunkSize = 100;
  let imported = 0;
  for (let i = 0; i < payload.length; i += chunkSize) {
    const batch = payload.slice(i, i + chunkSize);
    const { error } = await supabase
      .from("employees")
      .upsert(batch, { onConflict: "sp_number" });
    if (error) {
      console.error(`Upsert error on batch ${i}-${i + batch.length}:`, error.message);
      process.exit(1);
    }
    imported += batch.length;
  }

  const { count } = await supabase
    .from("employees")
    .select("id", { count: "exact", head: true });

  console.log("\n=== SUPABASE IMPORT COMPLETE ===");
  console.log(`Records upserted : ${imported}`);
  console.log(`Total in DB now  : ${count}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
