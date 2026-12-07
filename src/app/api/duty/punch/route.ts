import { NextResponse } from "next/server";
import { z } from "zod";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { writeAuditLog } from "@/lib/auth";
import {
  findOpenDutyEntryForPunchOut,
  getDateStringInTimeZone,
  getPreviousDateString,
  normalizeSpNumber,
} from "@/lib/attendance";
import {
  cosineSimilarity,
  FACE_MATCH_THRESHOLD,
  isValidDescriptor,
} from "@/lib/face-recognition";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import type { DutyEntry, Employee, Shift, ShiftCode } from "@/types/database";

const punchSchema = z.object({
  punchType: z.enum(["DUTY_IN", "DUTY_OUT"]),
  method: z.enum(["face_recognition", "simple_punch", "manual_sp"]),
  spNumber: z.string().optional(),
  faceDescriptor: z.array(z.number()).optional(),
  snapshotDataUrl: z.string().optional(),
});

interface FaceProfileRow {
  employee_id: string;
  descriptor: number[];
  consent_granted: boolean;
  is_active: boolean;
}

export async function POST(request: Request) {
  const ip = getClientIp(request);
  const rl = checkRateLimit(`duty-punch:${ip}`, 30, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: `Rate limit exceeded. Retry in ${rl.retryAfterSeconds}s.` },
      { status: 429 }
    );
  }

  try {
    const body = await request.json();
    const parsed = punchSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid punch request." },
        { status: 400 }
      );
    }

    const { punchType, method, snapshotDataUrl } = parsed.data;

    // Validate allowed methods per punch type
    if (punchType === "DUTY_IN" && method === "manual_sp") {
      return NextResponse.json(
        { error: "Use Face Recognition Punch or Simple Punch for Duty IN." },
        { status: 400 }
      );
    }
    if (punchType === "DUTY_OUT" && method === "simple_punch") {
      return NextResponse.json(
        { error: "Use Face Recognition Punch or Manual SP Number Entry for Duty OUT." },
        { status: 400 }
      );
    }

    const adminDb = createAdminSupabaseClient();
    let matchedEmployee: Employee | null = null;
    let confidenceScore: number | null = null;

    if (method === "face_recognition") {
      if (!isValidDescriptor(parsed.data.faceDescriptor)) {
        return NextResponse.json(
          { error: "Face capture data is required for Face Recognition Punch." },
          { status: 400 }
        );
      }

      // If SP number was also supplied, restrict check to that employee; otherwise match across enrolled active profiles
      let query = adminDb
        .from("face_profiles")
        .select("employee_id, descriptor, consent_granted, is_active")
        .eq("is_active", true)
        .eq("consent_granted", true);

      if (parsed.data.spNumber && normalizeSpNumber(parsed.data.spNumber).length >= 4) {
        const sp = normalizeSpNumber(parsed.data.spNumber);
        const { data: empLookup } = await adminDb
          .from("employees")
          .select("id")
          .eq("sp_number", sp)
          .maybeSingle<{ id: string }>();
        if (!empLookup) {
          return NextResponse.json(
            { error: "SP Number not found in the official Employee Master Database." },
            { status: 404 }
          );
        }
        query = query.eq("employee_id", empLookup.id);
      }

      const { data: profiles, error: fpErr } = await query;
      if (fpErr) {
        return NextResponse.json(
          { error: "Unable to query biometric templates." },
          { status: 500 }
        );
      }

      const candidates = (profiles ?? []) as FaceProfileRow[];
      if (candidates.length === 0) {
        return NextResponse.json(
          {
            error:
              "No active registered face profile found. Please register your face first or use Simple/Manual Punch.",
          },
          { status: 404 }
        );
      }

      let bestMatch: { employeeId: string; score: number } | null = null;
      for (const c of candidates) {
        if (!isValidDescriptor(c.descriptor)) continue;
        const score = cosineSimilarity(parsed.data.faceDescriptor, c.descriptor);
        if (!bestMatch || score > bestMatch.score) {
          bestMatch = { employeeId: c.employee_id, score };
        }
      }

      if (!bestMatch || bestMatch.score < FACE_MATCH_THRESHOLD) {
        return NextResponse.json(
          {
            error:
              "Face verification did not match with sufficient confidence. Ensure good lighting and try again, or use Simple/Manual Punch.",
            similarity: bestMatch ? Number(bestMatch.score.toFixed(3)) : 0,
          },
          { status: 401 }
        );
      }

      confidenceScore = Number(bestMatch.score.toFixed(4));
      const { data: emp } = await adminDb
        .from("employees")
        .select("*")
        .eq("id", bestMatch.employeeId)
        .maybeSingle<Employee>();
      matchedEmployee = emp ?? null;
    } else {
      const spNumber = normalizeSpNumber(parsed.data.spNumber ?? "");
      if (spNumber.length < 4) {
        return NextResponse.json(
          { error: "Please enter a valid SP Number." },
          { status: 400 }
        );
      }

      const { data: emp } = await adminDb
        .from("employees")
        .select("*")
        .eq("sp_number", spNumber)
        .maybeSingle<Employee>();
      matchedEmployee = emp ?? null;
    }

    if (!matchedEmployee) {
      return NextResponse.json(
        { error: "Unauthorized employee: SP Number does not exist in the official master database." },
        { status: 403 }
      );
    }

    if (!matchedEmployee.is_active) {
      return NextResponse.json(
        { error: "Employee account is deactivated. Contact your administrator." },
        { status: 403 }
      );
    }

    const now = new Date();
    const nowIso = now.toISOString();
    const todayDateStr = getDateStringInTimeZone(now, "Asia/Kolkata");
    const yesterdayDateStr = getPreviousDateString(todayDateStr);

    // Optional private upload of punch verification snapshot
    let punchPhotoPath: string | null = null;
    if (snapshotDataUrl && snapshotDataUrl.startsWith("data:image/jpeg;base64,")) {
      const base64 = snapshotDataUrl.replace(/^data:image\/jpeg;base64,/, "");
      const buf = Buffer.from(base64, "base64");
      if (buf.byteLength <= 3 * 1024 * 1024) {
        const storagePath = `${matchedEmployee.id}/${todayDateStr}-${punchType.toLowerCase()}-${Date.now()}.jpg`;
        const { error: upErr } = await adminDb.storage
          .from("punch-photos")
          .upload(storagePath, buf, { contentType: "image/jpeg", upsert: true });
        if (!upErr) punchPhotoPath = storagePath;
      }
    }

    // Fetch recent duty entries (yesterday & today) to validate punch sequences strictly
    const { data: recentData, error: recentErr } = await adminDb
      .from("duty_entries")
      .select("*")
      .eq("employee_id", matchedEmployee.id)
      .in("duty_date", [todayDateStr, yesterdayDateStr])
      .order("duty_in_at", { ascending: false });

    if (recentErr) {
      return NextResponse.json(
        { error: "Unable to verify existing duty records." },
        { status: 500 }
      );
    }

    const recentEntries = (recentData ?? []) as DutyEntry[];

    if (punchType === "DUTY_IN") {
      // Prevent duplicate Duty IN on same duty date (ignore rejected entries)
      const duplicateToday = recentEntries.find(
        (e) => e.duty_date === todayDateStr && e.duty_in_status !== "rejected"
      );
      if (duplicateToday) {
        return NextResponse.json(
          {
            error: `Duplicate Duty IN prevented: ${matchedEmployee.employee_name} (${matchedEmployee.sp_number}) already punched IN today (${todayDateStr}).`,
          },
          { status: 409 }
        );
      }

      // Resolve active shift allocation for today
      const { data: alloc } = await adminDb
        .from("shift_allocations")
        .select("shift_id")
        .eq("employee_id", matchedEmployee.id)
        .lte("effective_from", todayDateStr)
        .or(`effective_to.is.null,effective_to.gte.${todayDateStr}`)
        .order("effective_from", { ascending: false })
        .limit(1)
        .maybeSingle<{ shift_id: string }>();

      const shiftId = alloc?.shift_id ?? matchedEmployee.default_shift_id;
      let shiftCode: ShiftCode = "G";
      let isOvernight = false;

      if (shiftId) {
        const { data: shiftRow } = await adminDb
          .from("shifts")
          .select("*")
          .eq("id", shiftId)
          .maybeSingle<Shift>();
        if (shiftRow) {
          shiftCode = shiftRow.code;
          isOvernight = shiftRow.is_overnight;
        }
      }

      const { data: inserted, error: insErr } = await adminDb
        .from("duty_entries")
        .insert({
          employee_id: matchedEmployee.id,
          sp_number: matchedEmployee.sp_number,
          employee_name: matchedEmployee.employee_name,
          duty_date: todayDateStr,
          shift_id: shiftId ?? null,
          shift_code: shiftCode,
          is_overnight: isOvernight,
          duty_in_at: nowIso,
          duty_in_method: method,
          duty_in_status: "pending",
          duty_in_photo_path: punchPhotoPath,
          duty_in_confidence: confidenceScore,
          overall_status: "pending",
        } as never)
        .select("*")
        .single<DutyEntry>();

      if (insErr || !inserted) {
        if (insErr?.code === "23505") {
          return NextResponse.json(
            { error: "Duplicate Duty IN detected for today." },
            { status: 409 }
          );
        }
        return NextResponse.json(
          { error: insErr?.message ?? "Failed to record Duty IN." },
          { status: 500 }
        );
      }

      await writeAuditLog({
        actorRole: "employee",
        actorName: matchedEmployee.employee_name,
        action: "DUTY_IN_SUBMITTED",
        entityType: "duty_entries",
        entityId: inserted.id,
        newValues: {
          sp_number: matchedEmployee.sp_number,
          duty_date: todayDateStr,
          shift_code: shiftCode,
          method,
          status: "pending",
        },
        ipAddress: ip,
        userAgent: request.headers.get("user-agent"),
      });

      return NextResponse.json(
        {
          success: true,
          message: "Duty IN recorded and submitted for Admin Approval.",
          punch: {
            id: inserted.id,
            punchType: "DUTY_IN",
            spNumber: matchedEmployee.sp_number,
            employeeName: matchedEmployee.employee_name,
            designation: matchedEmployee.designation,
            dutyDate: inserted.duty_date,
            punchTime: inserted.duty_in_at,
            shiftCode: inserted.shift_code,
            method: inserted.duty_in_method,
            status: "Pending Approval",
            confidence: confidenceScore,
          },
        },
        { status: 201 }
      );
    }

    // ---- DUTY OUT ----
    // Check if employee already completed Duty OUT today
    const alreadyOutToday = recentEntries.find(
      (e) =>
        (e.duty_date === todayDateStr || e.duty_out_date === todayDateStr) &&
        e.duty_out_at !== null &&
        e.duty_in_status !== "rejected" &&
        e.duty_out_status !== "rejected"
    );

    const openEntry = findOpenDutyEntryForPunchOut(recentEntries, now, "Asia/Kolkata");

    if (!openEntry) {
      if (alreadyOutToday) {
        return NextResponse.json(
          {
            error: `Duplicate Duty OUT prevented: ${matchedEmployee.employee_name} (${matchedEmployee.sp_number}) has already submitted Duty OUT.`,
          },
          { status: 409 }
        );
      }
      return NextResponse.json(
        {
          error: `Duty OUT rejected: No active Duty IN found for ${matchedEmployee.employee_name} (${matchedEmployee.sp_number}). You must punch Duty IN first.`,
        },
        { status: 400 }
      );
    }

    const { data: updated, error: updErr } = await adminDb
      .from("duty_entries")
      .update({
        duty_out_at: nowIso,
        duty_out_date: todayDateStr,
        duty_out_method: method,
        duty_out_status: "pending",
        duty_out_photo_path: punchPhotoPath,
        duty_out_confidence: confidenceScore,
        overall_status: "pending",
      } as never)
      .eq("id", openEntry.id)
      .is("duty_out_at", null)
      .select("*")
      .single<DutyEntry>();

    if (updErr || !updated) {
      return NextResponse.json(
        { error: "Duplicate Duty OUT detected or entry already closed." },
        { status: 409 }
      );
    }

    await writeAuditLog({
      actorRole: "employee",
      actorName: matchedEmployee.employee_name,
      action: "DUTY_OUT_SUBMITTED",
      entityType: "duty_entries",
      entityId: updated.id,
      newValues: {
        sp_number: matchedEmployee.sp_number,
        duty_date: updated.duty_date,
        duty_out_date: todayDateStr,
        shift_code: updated.shift_code,
        is_overnight_next_day: todayDateStr > updated.duty_date,
        method,
        status: "pending",
      },
      ipAddress: ip,
      userAgent: request.headers.get("user-agent"),
    });

    return NextResponse.json({
      success: true,
      message: "Duty OUT recorded and submitted for Admin Approval.",
      punch: {
        id: updated.id,
        punchType: "DUTY_OUT",
        spNumber: matchedEmployee.sp_number,
        employeeName: matchedEmployee.employee_name,
        designation: matchedEmployee.designation,
        dutyDate: updated.duty_date,
        dutyOutDate: updated.duty_out_date,
        punchTime: updated.duty_out_at,
        shiftCode: updated.shift_code,
        method: updated.duty_out_method,
        status: "Pending Approval",
        overnightLinked: updated.duty_out_date !== updated.duty_date,
        confidence: confidenceScore,
      },
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to process duty punch." },
      { status: 500 }
    );
  }
}
