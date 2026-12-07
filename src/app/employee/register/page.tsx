"use client";

import React, { useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Eye,
  EyeOff,
  Loader2,
  Search,
  ShieldCheck,
  UserPlus,
  XCircle,
} from "lucide-react";
import { ThemeToggleButton } from "@/components/ThemeProvider";
import { FaceCameraCapture } from "@/components/FaceCameraCapture";
import type { VerifiedEmployeeResult } from "@/types/database";

export default function EmployeeRegisterPage() {
  const [spNumber, setSpNumber] = useState("");
  const [verifying, setVerifying] = useState(false);
  const [verifiedEmp, setVerifiedEmp] = useState<VerifiedEmployeeResult | null>(null);
  const [verifyError, setVerifyError] = useState<string | null>(null);

  const [phoneNumber, setPhoneNumber] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [biometricConsent, setBiometricConsent] = useState(false);
  const [capturedFace, setCapturedFace] = useState<{
    descriptor: number[];
    snapshotDataUrl: string;
    qualityScore: number;
  } | null>(null);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successData, setSuccessData] = useState<{
    sp_number: string;
    employee_name: string;
    designation: string;
  } | null>(null);

  const handleVerifySp = async () => {
    const cleanSp = spNumber.trim().toUpperCase();
    setSpNumber(cleanSp);
    setVerifiedEmp(null);
    setVerifyError(null);
    setError(null);

    if (cleanSp.length < 4) {
      setVerifyError("Enter your valid Safety Pass (SP) Number.");
      return;
    }

    setVerifying(true);
    try {
      const res = await fetch(`/api/employees/verify?sp=${encodeURIComponent(cleanSp)}`);
      const data = await res.json();
      if (!data.verified) {
        setVerifyError(data.error ?? "SP Number not found in official Employee Master Database.");
      } else {
        const emp = data.employee as VerifiedEmployeeResult;
        setVerifiedEmp(emp);
        if (emp.is_registered) {
          setVerifyError("This SP Number is already registered. Please sign in instead.");
        }
      }
    } catch {
      setVerifyError("Unable to reach verification server.");
    } finally {
      setVerifying(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!verifiedEmp || verifiedEmp.is_registered) {
      setError("A verified, unregistered SP Number from the official master database is required.");
      return;
    }
    if (!biometricConsent) {
      setError("Please review and accept the biometric face registration consent.");
      return;
    }
    if (!capturedFace) {
      setError("Please capture your face using the device camera before submitting.");
      return;
    }
    if (password !== confirmPassword) {
      setError("Password and Confirm Password do not match.");
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch("/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          spNumber: verifiedEmp.sp_number,
          phoneNumber,
          password,
          confirmPassword,
          biometricConsent: true,
          faceDescriptor: capturedFace.descriptor,
          faceSnapshotDataUrl: capturedFace.snapshotDataUrl,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Registration failed.");
        return;
      }

      setSuccessData(data.employee);
    } catch {
      setError("Network error while completing registration.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 px-4 py-6 dark:bg-[#060b16] sm:px-6">
      <div className="mx-auto max-w-xl">
        <header className="mb-6 flex items-center justify-between">
          <Link
            href="/"
            className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 shadow-sm transition hover:bg-slate-100 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200"
          >
            <ArrowLeft className="h-4 w-4" />
            Home
          </Link>
          <ThemeToggleButton />
        </header>

        {successData ? (
          <div className="rounded-3xl border border-emerald-300 bg-white p-8 text-center shadow-2xl dark:border-emerald-800 dark:bg-slate-900">
            <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-emerald-100 text-emerald-600 dark:bg-emerald-950 dark:text-emerald-400">
              <CheckCircle2 className="h-9 w-9" />
            </div>
            <h1 className="mt-4 text-2xl font-extrabold text-slate-900 dark:text-white">
              Registration Successful
            </h1>
            <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
              Welcome, <strong className="text-slate-900 dark:text-white">{successData.employee_name}</strong>{" "}
              ({successData.designation}). Your account and encrypted face template are linked to{" "}
              <span className="font-mono font-bold text-indigo-600 dark:text-indigo-400">
                {successData.sp_number}
              </span>
              .
            </p>
            <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:justify-center">
              <Link
                href="/employee/login"
                className="rounded-2xl bg-indigo-600 px-6 py-3 text-sm font-bold text-white shadow-lg shadow-indigo-500/25 transition hover:bg-indigo-500"
              >
                Proceed to Employee Login
              </Link>
              <Link
                href="/duty-entry"
                className="rounded-2xl border border-slate-300 px-6 py-3 text-sm font-semibold text-slate-700 transition hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                Go to Duty Entry
              </Link>
            </div>
          </div>
        ) : (
          <div className="rounded-3xl border border-slate-200/90 bg-white p-6 shadow-xl shadow-slate-900/5 dark:border-slate-800 dark:bg-slate-900/90 sm:p-8">
            <div className="mb-6 flex items-center gap-3">
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-indigo-600 to-violet-600 text-white shadow-lg shadow-indigo-500/30">
                <UserPlus className="h-6 w-6" />
              </div>
              <div>
                <h1 className="text-xl font-extrabold tracking-tight text-slate-900 dark:text-white">
                  Employee Registration
                </h1>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Verify your official Safety Pass (SP) Number &amp; enroll face biometrics
                </p>
              </div>
            </div>

            {error && (
              <div className="mb-5 flex items-start gap-2.5 rounded-2xl border border-rose-200 bg-rose-50 p-3.5 text-xs font-medium text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/50 dark:text-rose-300">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-5">
              {/* Step 1: SP Number Verification */}
              <div>
                <label className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400">
                  1. Safety Pass (SP) Number *
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    required
                    value={spNumber}
                    onChange={(e) => {
                      setSpNumber(e.target.value.toUpperCase());
                      setVerifiedEmp(null);
                      setVerifyError(null);
                    }}
                    placeholder="e.g., TW0924601448"
                    className="flex-1 rounded-xl border border-slate-300 bg-slate-50 px-3.5 py-3 font-mono text-sm font-bold uppercase tracking-wider text-slate-900 outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                  />
                  <button
                    type="button"
                    disabled={verifying}
                    onClick={() => void handleVerifySp()}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-3 text-xs font-bold text-white shadow-sm transition hover:bg-indigo-500 disabled:opacity-50"
                  >
                    {verifying ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Search className="h-4 w-4" />
                    )}
                    Verify SP
                  </button>
                </div>

                {/* Green Tick vs Red Cross */}
                {verifiedEmp && !verifiedEmp.is_registered && (
                  <div className="mt-3 flex items-center gap-3 rounded-2xl border border-emerald-300 bg-emerald-50/90 p-3.5 dark:border-emerald-800 dark:bg-emerald-950/40">
                    <CheckCircle2 className="h-7 w-7 shrink-0 text-emerald-600 dark:text-emerald-400" />
                    <div>
                      <p className="text-xs font-bold text-emerald-800 dark:text-emerald-300">
                        Master Record Verified
                      </p>
                      <p className="text-sm font-extrabold text-slate-900 dark:text-white">
                        {verifiedEmp.employee_name}
                      </p>
                      <p className="text-xs text-slate-600 dark:text-slate-300">
                        Designation: {verifiedEmp.designation || "Staff"} &bull; Shift{" "}
                        {verifiedEmp.assigned_shift_code}
                      </p>
                    </div>
                  </div>
                )}

                {verifyError && (
                  <div className="mt-3 flex items-center gap-3 rounded-2xl border border-rose-300 bg-rose-50/90 p-3.5 dark:border-rose-900/60 dark:bg-rose-950/40">
                    <XCircle className="h-7 w-7 shrink-0 text-rose-600 dark:text-rose-400" />
                    <div>
                      <p className="text-xs font-bold text-rose-800 dark:text-rose-300">
                        Not Authorized for Registration
                      </p>
                      <p className="text-xs text-rose-700 dark:text-rose-400">{verifyError}</p>
                    </div>
                  </div>
                )}
              </div>

              {/* Step 2: Face Biometric Registration with Explicit Consent */}
              <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-950/60">
                <p className="mb-2 text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400">
                  2. Face Biometric Registration *
                </p>

                <label className="mb-4 flex cursor-pointer items-start gap-2.5 rounded-xl border border-indigo-200/80 bg-indigo-50/70 p-3 text-xs leading-relaxed text-slate-700 dark:border-indigo-900/50 dark:bg-indigo-950/40 dark:text-slate-300">
                  <input
                    type="checkbox"
                    checked={biometricConsent}
                    onChange={(e) => setBiometricConsent(e.target.checked)}
                    className="mt-0.5 h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                  />
                  <span>
                    <strong className="text-indigo-800 dark:text-indigo-300">
                      Biometric Consent:
                    </strong>{" "}
                    I explicitly consent to capture and securely store my private facial template
                    solely for Duty IN / Duty OUT attendance verification. I understand I may
                    withdraw consent at any time from my dashboard and use authorized Simple/Manual
                    Punch instead.
                  </span>
                </label>

                <FaceCameraCapture
                  actionLabel="Capture Face for Registration"
                  capturedPreview={capturedFace?.snapshotDataUrl ?? null}
                  onCaptured={(res) => setCapturedFace(res)}
                  onReset={() => setCapturedFace(null)}
                />
              </div>

              {/* Step 3: Contact & Strong Password */}
              <div>
                <label className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400">
                  3. Mobile Phone Number *
                </label>
                <input
                  type="tel"
                  required
                  value={phoneNumber}
                  onChange={(e) => setPhoneNumber(e.target.value.replace(/[^0-9+]/g, ""))}
                  placeholder="10-digit mobile number (e.g., 9876543210)"
                  className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3.5 py-3 text-sm text-slate-900 outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                />
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400">
                    4. Password *
                  </label>
                  <div className="relative">
                    <input
                      type={showPassword ? "text" : "password"}
                      required
                      minLength={8}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Min 8 chars, A-z, 0-9"
                      className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3.5 py-3 pr-10 text-sm text-slate-900 outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      className="absolute right-3 top-3 text-slate-400 hover:text-slate-600"
                    >
                      {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400">
                    5. Confirm Password *
                  </label>
                  <input
                    type={showPassword ? "text" : "password"}
                    required
                    minLength={8}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Re-enter password"
                    className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3.5 py-3 text-sm text-slate-900 outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                  />
                </div>
              </div>

              <p className="flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                <ShieldCheck className="h-3.5 w-3.5 text-emerald-500" />
                Passwords are securely hashed via Supabase Auth; never stored in plain text.
              </p>

              <button
                type="submit"
                disabled={submitting || !verifiedEmp || verifiedEmp.is_registered}
                className="flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-indigo-600 to-violet-600 py-3.5 text-sm font-bold text-white shadow-lg shadow-indigo-500/25 transition hover:from-indigo-500 hover:to-violet-500 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {submitting ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Creating Verified Account...
                  </>
                ) : (
                  "Complete Registration"
                )}
              </button>
            </form>

            <p className="mt-5 text-center text-xs text-slate-500 dark:text-slate-400">
              Already registered?{" "}
              <Link
                href="/employee/login"
                className="font-bold text-indigo-600 hover:underline dark:text-indigo-400"
              >
                Sign in to Employee Portal
              </Link>
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
