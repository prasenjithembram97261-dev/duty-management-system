"use client";

import React, { useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  ArrowLeft,
  Camera,
  CheckCircle2,
  Clock,
  Fingerprint,
  Keyboard,
  Loader2,
  LogIn,
  LogOut,
  Search,
  XCircle,
} from "lucide-react";
import { ThemeToggleButton } from "@/components/ThemeProvider";
import { FaceCameraCapture } from "@/components/FaceCameraCapture";
import type { VerifiedEmployeeResult } from "@/types/database";

type ActiveTab = "DUTY_IN" | "DUTY_OUT";
type InMode = "face_recognition" | "simple_punch";
type OutMode = "face_recognition" | "manual_sp";

interface PunchReceipt {
  id: string;
  punchType: "DUTY_IN" | "DUTY_OUT";
  spNumber: string;
  employeeName: string;
  designation: string;
  dutyDate: string;
  dutyOutDate?: string;
  punchTime: string;
  shiftCode: string;
  method: string;
  status: string;
  overnightLinked?: boolean;
  confidence?: number | null;
}

export default function DutyEntryPage() {
  const [activeTab, setActiveTab] = useState<ActiveTab>("DUTY_IN");
  const [inMode, setInMode] = useState<InMode>("face_recognition");
  const [outMode, setOutMode] = useState<OutMode>("face_recognition");

  // SP lookup state
  const [spInput, setSpInput] = useState("");
  const [verifying, setVerifying] = useState(false);
  const [verifiedEmp, setVerifiedEmp] = useState<VerifiedEmployeeResult | null>(null);
  const [verifyError, setVerifyError] = useState<string | null>(null);

  // Face capture state
  const [capturedFace, setCapturedFace] = useState<{
    descriptor: number[];
    snapshotDataUrl: string;
    qualityScore: number;
  } | null>(null);

  // Confirmation modal & submission state
  const [showConfirmModal, setShowConfirmModal] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<PunchReceipt | null>(null);

  const currentMethod = activeTab === "DUTY_IN" ? inMode : outMode;

  const resetForms = () => {
    setVerifiedEmp(null);
    setVerifyError(null);
    setCapturedFace(null);
    setSubmitError(null);
    setShowConfirmModal(false);
  };

  const handleVerifySp = async (spValue?: string) => {
    const sp = (spValue ?? spInput).trim().toUpperCase();
    setSpInput(sp);
    setVerifiedEmp(null);
    setVerifyError(null);
    setSubmitError(null);

    if (sp.length < 4) {
      setVerifyError("Enter a valid SP Number (e.g., TW0924601448).");
      return;
    }

    setVerifying(true);
    try {
      const res = await fetch(`/api/employees/verify?sp=${encodeURIComponent(sp)}`);
      const data = await res.json();
      if (!data.verified) {
        setVerifyError(data.error ?? "SP Number not found in Employee Master Database.");
      } else {
        setVerifiedEmp(data.employee as VerifiedEmployeeResult);
      }
    } catch {
      setVerifyError("Network error while verifying SP Number.");
    } finally {
      setVerifying(false);
    }
  };

  const handleSubmitPunch = async () => {
    setSubmitting(true);
    setSubmitError(null);

    try {
      const payload: Record<string, unknown> = {
        punchType: activeTab,
        method: currentMethod,
      };

      if (currentMethod === "face_recognition") {
        if (!capturedFace) {
          setSubmitError("Please capture your face first.");
          setSubmitting(false);
          return;
        }
        payload.faceDescriptor = capturedFace.descriptor;
        payload.snapshotDataUrl = capturedFace.snapshotDataUrl;
        if (spInput.trim().length >= 4) {
          payload.spNumber = spInput.trim().toUpperCase();
        }
      } else {
        if (!verifiedEmp) {
          setSubmitError("Please verify your SP Number against the Employee Master Database first.");
          setSubmitting(false);
          return;
        }
        payload.spNumber = verifiedEmp.sp_number;
      }

      const res = await fetch("/api/duty/punch", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const data = await res.json();
      if (!res.ok) {
        setSubmitError(data.error ?? "Failed to submit duty punch.");
        setShowConfirmModal(false);
        return;
      }

      setReceipt(data.punch as PunchReceipt);
      setShowConfirmModal(false);
      setCapturedFace(null);
    } catch {
      setSubmitError("Unable to reach the server. Please check your connection.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 px-4 py-5 dark:bg-[#060b16] sm:px-6">
      <div className="mx-auto max-w-2xl">
        {/* Header */}
        <header className="mb-6 flex items-center justify-between">
          <Link
            href="/"
            className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 shadow-sm transition hover:bg-slate-100 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <ArrowLeft className="h-4 w-4" />
            Home
          </Link>
          <div className="text-center">
            <h1 className="text-lg font-extrabold tracking-tight text-slate-900 dark:text-white sm:text-xl">
              DUTY ENTRY
            </h1>
            <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
              All punches enter Pending Approval
            </p>
          </div>
          <ThemeToggleButton />
        </header>

        {/* Duty IN / Duty OUT Primary Switch */}
        <div className="mb-5 grid grid-cols-2 gap-2 rounded-2xl border border-slate-200 bg-white p-1.5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <button
            type="button"
            onClick={() => {
              setActiveTab("DUTY_IN");
              setReceipt(null);
              resetForms();
            }}
            className={`flex items-center justify-center gap-2 rounded-xl py-3 text-sm font-bold transition ${
              activeTab === "DUTY_IN"
                ? "bg-gradient-to-r from-emerald-600 to-teal-600 text-white shadow-md shadow-emerald-500/25"
                : "text-slate-600 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
            }`}
          >
            <LogIn className="h-4 w-4" />
            Duty IN
          </button>
          <button
            type="button"
            onClick={() => {
              setActiveTab("DUTY_OUT");
              setReceipt(null);
              resetForms();
            }}
            className={`flex items-center justify-center gap-2 rounded-xl py-3 text-sm font-bold transition ${
              activeTab === "DUTY_OUT"
                ? "bg-gradient-to-r from-indigo-600 to-violet-600 text-white shadow-md shadow-indigo-500/25"
                : "text-slate-600 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
            }`}
          >
            <LogOut className="h-4 w-4" />
            Duty OUT
          </button>
        </div>

        {/* Success Receipt Banner */}
        {receipt && (
          <div className="mb-5 rounded-3xl border border-emerald-300 bg-emerald-50 p-5 shadow-lg dark:border-emerald-800 dark:bg-emerald-950/50">
            <div className="flex items-start gap-3">
              <CheckCircle2 className="mt-0.5 h-6 w-6 shrink-0 text-emerald-600 dark:text-emerald-400" />
              <div className="flex-1">
                <h2 className="text-base font-bold text-emerald-900 dark:text-emerald-200">
                  {receipt.punchType === "DUTY_IN" ? "Duty IN Recorded" : "Duty OUT Recorded"}
                </h2>
                <p className="mt-0.5 text-xs text-emerald-700 dark:text-emerald-300">
                  Submitted successfully with status: <strong>{receipt.status}</strong>. Confirmed
                  attendance updates automatically once approved by Admin.
                </p>

                <div className="mt-4 grid grid-cols-2 gap-2.5 rounded-2xl bg-white/80 p-3.5 text-xs dark:bg-slate-900/80">
                  <div>
                    <span className="text-slate-500">Employee</span>
                    <p className="font-bold text-slate-900 dark:text-white">{receipt.employeeName}</p>
                  </div>
                  <div>
                    <span className="text-slate-500">SP Number</span>
                    <p className="font-mono font-bold text-slate-900 dark:text-white">
                      {receipt.spNumber}
                    </p>
                  </div>
                  <div>
                    <span className="text-slate-500">Shift / Duty Date</span>
                    <p className="font-semibold text-slate-900 dark:text-white">
                      {receipt.shiftCode} Shift &bull; {receipt.dutyDate}
                    </p>
                  </div>
                  <div>
                    <span className="text-slate-500">Punch Time</span>
                    <p className="tabular-nums font-semibold text-slate-900 dark:text-white">
                      {new Intl.DateTimeFormat("en-US", {
                        hour: "2-digit",
                        minute: "2-digit",
                        second: "2-digit",
                        hour12: true,
                        timeZone: "Asia/Kolkata",
                      }).format(new Date(receipt.punchTime))}
                    </p>
                  </div>
                  <div>
                    <span className="text-slate-500">Method</span>
                    <p className="font-semibold capitalize text-slate-900 dark:text-white">
                      {receipt.method.replace("_", " ")}
                    </p>
                  </div>
                  <div>
                    <span className="text-slate-500">Approval Status</span>
                    <p className="font-bold text-amber-600 dark:text-amber-400">{receipt.status}</p>
                  </div>
                </div>

                {receipt.overnightLinked && (
                  <p className="mt-2.5 text-xs font-medium text-indigo-700 dark:text-indigo-300">
                    Overnight C-Shift detected: Duty OUT ({receipt.dutyOutDate}) automatically linked
                    to Shift Date {receipt.dutyDate}.
                  </p>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Main Card */}
        <div className="rounded-3xl border border-slate-200/90 bg-white p-5 shadow-xl shadow-slate-900/5 dark:border-slate-800 dark:bg-slate-900/90 sm:p-6">
          {/* Method Selector */}
          <div className="mb-5">
            <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Select {activeTab === "DUTY_IN" ? "Duty IN" : "Duty OUT"} Method
            </p>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => {
                  if (activeTab === "DUTY_IN") setInMode("face_recognition");
                  else setOutMode("face_recognition");
                  resetForms();
                }}
                className={`flex items-center justify-center gap-2 rounded-2xl border p-3 text-xs font-semibold transition sm:text-sm ${
                  currentMethod === "face_recognition"
                    ? "border-indigo-500 bg-indigo-50 text-indigo-700 dark:border-indigo-400 dark:bg-indigo-950/60 dark:text-indigo-300"
                    : "border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100 dark:border-slate-800 dark:bg-slate-800/50 dark:text-slate-400"
                }`}
              >
                <Camera className="h-4 w-4 shrink-0" />
                Face Recognition
              </button>

              <button
                type="button"
                onClick={() => {
                  if (activeTab === "DUTY_IN") setInMode("simple_punch");
                  else setOutMode("manual_sp");
                  resetForms();
                }}
                className={`flex items-center justify-center gap-2 rounded-2xl border p-3 text-xs font-semibold transition sm:text-sm ${
                  currentMethod !== "face_recognition"
                    ? "border-indigo-500 bg-indigo-50 text-indigo-700 dark:border-indigo-400 dark:bg-indigo-950/60 dark:text-indigo-300"
                    : "border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100 dark:border-slate-800 dark:bg-slate-800/50 dark:text-slate-400"
                }`}
              >
                {activeTab === "DUTY_IN" ? (
                  <>
                    <Fingerprint className="h-4 w-4 shrink-0" />
                    Simple Punch
                  </>
                ) : (
                  <>
                    <Keyboard className="h-4 w-4 shrink-0" />
                    Manual SP Entry
                  </>
                )}
              </button>
            </div>
          </div>

          {submitError && (
            <div className="mb-4 flex items-start gap-2.5 rounded-2xl border border-rose-200 bg-rose-50 p-3.5 text-xs font-medium text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/50 dark:text-rose-300">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{submitError}</span>
            </div>
          )}

          {/* FACE RECOGNITION FLOW */}
          {currentMethod === "face_recognition" ? (
            <div className="space-y-4">
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Optional SP Number (for faster 1:1 verification)
                </label>
                <input
                  type="text"
                  value={spInput}
                  onChange={(e) => setSpInput(e.target.value.toUpperCase())}
                  placeholder="e.g., TW0924601448 (optional)"
                  className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3.5 py-2.5 font-mono text-sm uppercase tracking-wider text-slate-900 outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                />
              </div>

              <FaceCameraCapture
                actionLabel="Capture & Verify Face"
                capturedPreview={capturedFace?.snapshotDataUrl ?? null}
                onCaptured={(res) => setCapturedFace(res)}
                onReset={() => setCapturedFace(null)}
              />

              <button
                type="button"
                disabled={!capturedFace || submitting}
                onClick={() => void handleSubmitPunch()}
                className={`flex w-full items-center justify-center gap-2 rounded-2xl py-3.5 text-sm font-bold text-white shadow-lg transition disabled:cursor-not-allowed disabled:opacity-50 ${
                  activeTab === "DUTY_IN"
                    ? "bg-gradient-to-r from-emerald-600 to-teal-600 shadow-emerald-500/25 hover:from-emerald-500 hover:to-teal-500"
                    : "bg-gradient-to-r from-indigo-600 to-violet-600 shadow-indigo-500/25 hover:from-indigo-500 hover:to-violet-500"
                }`}
              >
                {submitting ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Verifying Face &amp; Submitting...
                  </>
                ) : (
                  <>
                    <Clock className="h-4 w-4" />
                    Submit {activeTab === "DUTY_IN" ? "Duty IN" : "Duty OUT"} (Face Punch)
                  </>
                )}
              </button>
            </div>
          ) : (
            /* SIMPLE PUNCH (DUTY IN) / MANUAL SP ENTRY (DUTY OUT) */
            <div className="space-y-4">
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Safety Pass (SP) Number
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={spInput}
                    onChange={(e) => {
                      setSpInput(e.target.value.toUpperCase());
                      setVerifiedEmp(null);
                      setVerifyError(null);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        void handleVerifySp();
                      }
                    }}
                    placeholder="Enter SP Number (e.g., TW0924601448)"
                    className="flex-1 rounded-xl border border-slate-300 bg-slate-50 px-3.5 py-3 font-mono text-sm font-semibold uppercase tracking-wider text-slate-900 outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                  />
                  <button
                    type="button"
                    disabled={verifying}
                    onClick={() => void handleVerifySp()}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-3 text-xs font-bold text-white transition hover:bg-slate-800 disabled:opacity-50 dark:bg-indigo-600 dark:hover:bg-indigo-500"
                  >
                    {verifying ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Search className="h-4 w-4" />
                    )}
                    Verify
                  </button>
                </div>
              </div>

              {/* Verification Status Card */}
              {verifiedEmp && (
                <div className="rounded-2xl border border-emerald-300 bg-emerald-50/80 p-4 dark:border-emerald-800 dark:bg-emerald-950/40">
                  <div className="flex items-center gap-3">
                    <CheckCircle2 className="h-7 w-7 shrink-0 text-emerald-600 dark:text-emerald-400" />
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-semibold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
                        Verified Official Master Record
                      </p>
                      <p className="truncate text-base font-bold text-slate-900 dark:text-white">
                        {verifiedEmp.employee_name}
                      </p>
                      <p className="text-xs text-slate-600 dark:text-slate-300">
                        {verifiedEmp.designation || "Employee"} &bull;{" "}
                        <span className="font-mono font-semibold">{verifiedEmp.sp_number}</span>{" "}
                        &bull; {verifiedEmp.assigned_shift_code} Shift
                      </p>
                    </div>
                  </div>
                </div>
              )}

              {verifyError && (
                <div className="flex items-center gap-3 rounded-2xl border border-rose-300 bg-rose-50/80 p-4 dark:border-rose-900/60 dark:bg-rose-950/40">
                  <XCircle className="h-7 w-7 shrink-0 text-rose-600 dark:text-rose-400" />
                  <div>
                    <p className="text-xs font-bold text-rose-800 dark:text-rose-300">
                      Verification Failed
                    </p>
                    <p className="text-xs text-rose-700 dark:text-rose-400">{verifyError}</p>
                  </div>
                </div>
              )}

              <button
                type="button"
                disabled={!verifiedEmp || submitting}
                onClick={() => setShowConfirmModal(true)}
                className={`flex w-full items-center justify-center gap-2 rounded-2xl py-3.5 text-sm font-bold text-white shadow-lg transition disabled:cursor-not-allowed disabled:opacity-50 ${
                  activeTab === "DUTY_IN"
                    ? "bg-gradient-to-r from-emerald-600 to-teal-600 shadow-emerald-500/25 hover:from-emerald-500 hover:to-teal-500"
                    : "bg-gradient-to-r from-indigo-600 to-violet-600 shadow-indigo-500/25 hover:from-indigo-500 hover:to-violet-500"
                }`}
              >
                <Clock className="h-4 w-4" />
                {activeTab === "DUTY_IN" ? "Proceed to Duty IN Punch" : "Proceed to Duty OUT Punch"}
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Confirmation Dialog */}
      {showConfirmModal && verifiedEmp && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-3xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-slate-800 dark:bg-slate-900">
            <h3 className="text-lg font-bold text-slate-900 dark:text-white">
              Confirm {activeTab === "DUTY_IN" ? "Duty IN" : "Duty OUT"} Punch
            </h3>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Verify employee identity before submitting to the attendance queue.
            </p>

            <div className="mt-4 space-y-2 rounded-2xl bg-slate-50 p-4 text-sm dark:bg-slate-950">
              <div className="flex justify-between">
                <span className="text-slate-500">Employee Name</span>
                <span className="font-bold text-slate-900 dark:text-white">
                  {verifiedEmp.employee_name}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">SP Number</span>
                <span className="font-mono font-bold text-indigo-600 dark:text-indigo-400">
                  {verifiedEmp.sp_number}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Designation</span>
                <span className="font-medium text-slate-800 dark:text-slate-200">
                  {verifiedEmp.designation || "N/A"}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Punch Type</span>
                <span className="font-bold text-emerald-600 dark:text-emerald-400">
                  {activeTab === "DUTY_IN" ? "Duty IN" : "Duty OUT"}
                </span>
              </div>
            </div>

            <div className="mt-5 flex gap-2.5">
              <button
                type="button"
                disabled={submitting}
                onClick={() => setShowConfirmModal(false)}
                className="flex-1 rounded-xl border border-slate-300 py-3 text-sm font-semibold text-slate-700 transition hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={() => void handleSubmitPunch()}
                className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-indigo-600 py-3 text-sm font-bold text-white shadow-lg shadow-indigo-500/25 transition hover:bg-indigo-500 disabled:opacity-50"
              >
                {submitting ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  "Punch / Submit"
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
