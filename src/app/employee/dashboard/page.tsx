"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  Briefcase,
  Calendar,
  CalendarOff,
  Camera,
  CheckCircle2,
  Clock,
  Fingerprint,
  Loader2,
  LogOut,
  Moon,
  Phone,
  ShieldCheck,
  Sun,
  Sunrise,
  Sunset,
  User,
} from "lucide-react";
import { ThemeToggleButton } from "@/components/ThemeProvider";
import { SafetyPassModal } from "@/components/SafetyPassModal";
import { FaceCameraCapture } from "@/components/FaceCameraCapture";
import type {
  AttendanceSummaryStats,
  DutyEntry,
  MonthlyAttendanceRow,
} from "@/types/database";

const MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

interface DashboardResponse {
  filter: { year: number; month: number };
  profile: {
    employeeId: string;
    employeeName: string;
    spNumber: string;
    designation: string;
    phoneNumber: string | null;
    shiftCode: string;
    profilePhotoUrl: string | null;
    biometricConsent: boolean;
    safetyPass: {
      url: string | null;
      fileName: string | null;
      mimeType: string | null;
      validFrom: string | null;
      validUntil: string | null;
    } | null;
  };
  monthlySummary: AttendanceSummaryStats;
  yearlySummary: AttendanceSummaryStats;
  monthlyAttendance: MonthlyAttendanceRow[];
  pendingRecords: DutyEntry[];
}

export default function EmployeeDashboardPage() {
  const router = useRouter();
  const now = new Date();
  const [year, setYear] = useState(now.getFullYear());
  const [month, setMonth] = useState(now.getMonth() + 1);
  const [data, setData] = useState<DashboardResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [safetyPassOpen, setSafetyPassOpen] = useState(false);
  const [bioModalOpen, setBioModalOpen] = useState(false);
  const [bioWorking, setBioWorking] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const loadDashboard = useCallback(async (y: number, m: number) => {
    setLoading(true);
    try {
      const res = await fetch(`/api/employee/dashboard?year=${y}&month=${m}`, {
        cache: "no-store",
      });
      if (res.status === 401) {
        router.push("/employee/login");
        return;
      }
      const json = await res.json();
      if (res.ok) setData(json as DashboardResponse);
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    void loadDashboard(year, month);
  }, [year, month, loadDashboard]);

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingPhoto(true);
    try {
      const form = new FormData();
      form.append("file", file);
      const res = await fetch("/api/employee/profile-photo", {
        method: "POST",
        body: form,
      });
      const json = await res.json();
      if (res.ok) {
        setToast("Profile picture updated successfully.");
        void loadDashboard(year, month);
      } else {
        setToast(json.error ?? "Failed to upload photo.");
      }
    } finally {
      setUploadingPhoto(false);
    }
  };

  const handleWithdrawConsent = async () => {
    setBioWorking(true);
    try {
      const res = await fetch("/api/employee/biometric-consent", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "withdraw" }),
      });
      const json = await res.json();
      setToast(json.message ?? json.error ?? "Updated.");
      setBioModalOpen(false);
      void loadDashboard(year, month);
    } finally {
      setBioWorking(false);
    }
  };

  const handleReEnrollFace = async (descriptor: number[]) => {
    setBioWorking(true);
    try {
      const res = await fetch("/api/employee/biometric-consent", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "grant", faceDescriptor: descriptor }),
      });
      const json = await res.json();
      setToast(json.message ?? json.error ?? "Updated.");
      setBioModalOpen(false);
      void loadDashboard(year, month);
    } finally {
      setBioWorking(false);
    }
  };

  const handleLogout = async () => {
    await fetch("/api/auth/logout", { method: "POST" });
    router.push("/employee/login");
  };

  const years = Array.from({ length: 6 }, (_, i) => now.getFullYear() - 3 + i);

  if (loading && !data) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 dark:bg-[#060b16]">
        <div className="flex flex-col items-center gap-3">
          <Loader2 className="h-8 w-8 animate-spin text-indigo-600" />
          <p className="text-sm font-medium text-slate-500">Loading your attendance dashboard...</p>
        </div>
      </div>
    );
  }

  if (!data) return null;

  const { profile, monthlySummary, yearlySummary, monthlyAttendance, pendingRecords } = data;

  const summaryCards = [
    { label: "Total Duty", value: monthlySummary.totalDuty, icon: CheckCircle2, color: "from-emerald-500 to-teal-600" },
    { label: "A Shift Duty", value: monthlySummary.aShiftDuty, icon: Sunrise, color: "from-blue-500 to-cyan-600" },
    { label: "B Shift Duty", value: monthlySummary.bShiftDuty, icon: Sunset, color: "from-violet-500 to-purple-600" },
    { label: "C Shift Duty", value: monthlySummary.cShiftDuty, icon: Moon, color: "from-pink-500 to-rose-600" },
    { label: "G Shift Duty", value: monthlySummary.gShiftDuty, icon: Sun, color: "from-indigo-500 to-blue-600" },
    { label: "Total OFF Days", value: monthlySummary.totalOffDays, icon: CalendarOff, color: "from-rose-500 to-red-600" },
    { label: "Total Leave Days", value: monthlySummary.totalLeaveDays, icon: Calendar, color: "from-amber-500 to-orange-600" },
  ];

  const statusBadge = (status: MonthlyAttendanceRow["status"]) => {
    switch (status) {
      case "Present":
        return "bg-emerald-100 text-emerald-800 border-emerald-200 dark:bg-emerald-950/70 dark:text-emerald-300 dark:border-emerald-800";
      case "OFF":
        return "bg-rose-100 text-rose-800 border-rose-200 dark:bg-rose-950/70 dark:text-rose-300 dark:border-rose-800";
      case "Leave":
        return "bg-sky-100 text-sky-800 border-sky-200 dark:bg-sky-950/70 dark:text-sky-300 dark:border-sky-800";
      case "Missing Punch":
        return "bg-orange-100 text-orange-800 border-orange-200 dark:bg-orange-950/70 dark:text-orange-300 dark:border-orange-800";
      case "Pending":
        return "bg-amber-100 text-amber-800 border-amber-200 dark:bg-amber-950/70 dark:text-amber-300 dark:border-amber-800";
      case "Rejected":
        return "bg-red-100 text-red-800 border-red-200 dark:bg-red-950/70 dark:text-red-300 dark:border-red-800";
      case "Upcoming":
        return "bg-slate-100 text-slate-500 border-slate-200 dark:bg-slate-800/60 dark:text-slate-400 dark:border-slate-700";
      default:
        return "bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-900 dark:text-slate-400 dark:border-slate-800";
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 pb-12 dark:bg-[#060b16]">
      {/* Top Navbar */}
      <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/85 backdrop-blur-md dark:border-slate-800/80 dark:bg-slate-950/85">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-3.5 sm:px-6">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-600 to-blue-600 text-white shadow">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <div>
              <p className="text-sm font-bold text-slate-900 dark:text-white">Employee Portal</p>
              <p className="font-mono text-[11px] font-semibold text-indigo-600 dark:text-indigo-400">
                {profile.spNumber}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <Link
              href="/duty-entry"
              className="hidden items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-bold text-white shadow-sm transition hover:bg-emerald-500 sm:inline-flex"
            >
              <Fingerprint className="h-4 w-4" />
              Punch Duty
            </Link>
            <ThemeToggleButton />
            <button
              type="button"
              onClick={handleLogout}
              className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 transition hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              <LogOut className="h-4 w-4 text-rose-500" />
              <span className="hidden sm:inline">Logout</span>
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl space-y-6 px-4 pt-6 sm:px-6">
        {toast && (
          <div className="flex items-center justify-between rounded-2xl border border-indigo-200 bg-indigo-50 px-4 py-3 text-xs font-semibold text-indigo-800 dark:border-indigo-800 dark:bg-indigo-950/60 dark:text-indigo-200">
            <span>{toast}</span>
            <button type="button" onClick={() => setToast(null)} className="font-bold">
              &times;
            </button>
          </div>
        )}

        {/* Profile Section + Year/Month Filters */}
        <section className="grid grid-cols-1 gap-5 lg:grid-cols-3">
          <div className="rounded-3xl border border-slate-200/90 bg-white p-5 shadow-lg shadow-slate-900/5 dark:border-slate-800 dark:bg-slate-900/90 lg:col-span-2">
            <div className="flex flex-col items-start gap-5 sm:flex-row sm:items-center">
              {/* Editable Profile Picture */}
              <div className="relative shrink-0">
                <div className="h-24 w-24 overflow-hidden rounded-3xl border-2 border-indigo-500/30 bg-slate-100 shadow-md dark:bg-slate-800">
                  {profile.profilePhotoUrl ? (
                    <img
                      src={profile.profilePhotoUrl}
                      alt={profile.employeeName}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center text-slate-400">
                      <User className="h-10 w-10" />
                    </div>
                  )}
                </div>
                <label className="absolute -bottom-2 -right-2 flex h-9 w-9 cursor-pointer items-center justify-center rounded-xl bg-indigo-600 text-white shadow-lg transition hover:bg-indigo-500">
                  {uploadingPhoto ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Camera className="h-4 w-4" />
                  )}
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    onChange={handlePhotoUpload}
                    className="hidden"
                  />
                </label>
              </div>

              {/* Immutable Employee Master Details */}
              <div className="min-w-0 flex-1 space-y-1.5">
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="text-xl font-extrabold tracking-tight text-slate-900 dark:text-white sm:text-2xl">
                    {profile.employeeName}
                  </h1>
                  <span className="rounded-full bg-indigo-100 px-2.5 py-0.5 text-xs font-bold text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300">
                    {profile.shiftCode} Shift
                  </span>
                </div>
                <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-600 dark:text-slate-400">
                  <span className="inline-flex items-center gap-1 font-mono font-bold text-slate-800 dark:text-slate-200">
                    <ShieldCheck className="h-3.5 w-3.5 text-emerald-500" />
                    {profile.spNumber}
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <Briefcase className="h-3.5 w-3.5 text-indigo-500" />
                    {profile.designation || "Staff"}
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <Phone className="h-3.5 w-3.5 text-sky-500" />
                    {profile.phoneNumber || "Not set"}
                  </span>
                </div>
                <p className="text-[11px] text-slate-400">
                  Employee Name &amp; SP Number are locked to the verified Employee Master Database.
                </p>

                <div className="flex flex-wrap gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setSafetyPassOpen(true)}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 px-4 py-2 text-xs font-bold text-white shadow-md shadow-indigo-500/20 transition hover:from-indigo-500 hover:to-violet-500"
                  >
                    <ShieldCheck className="h-4 w-4" />
                    View Safety Pass
                  </button>
                  <button
                    type="button"
                    onClick={() => setBioModalOpen(true)}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                  >
                    <Fingerprint className="h-4 w-4 text-emerald-500" />
                    Biometrics: {profile.biometricConsent ? "Active" : "Withdrawn"}
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* Year & Month Filters Card */}
          <div className="flex flex-col justify-between rounded-3xl border border-slate-200/90 bg-white p-5 shadow-lg shadow-slate-900/5 dark:border-slate-800 dark:bg-slate-900/90">
            <div>
              <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Attendance Period Filter
              </h2>
              <div className="mt-3 grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-slate-500">Year</label>
                  <select
                    value={year}
                    onChange={(e) => setYear(Number(e.target.value))}
                    className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3 py-2.5 text-sm font-bold text-slate-900 outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                  >
                    {years.map((y) => (
                      <option key={y} value={y}>
                        {y}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-slate-500">Month</label>
                  <select
                    value={month}
                    onChange={(e) => setMonth(Number(e.target.value))}
                    className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3 py-2.5 text-sm font-bold text-slate-900 outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                  >
                    {MONTHS.map((label, idx) => (
                      <option key={label} value={idx + 1}>
                        {label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </div>

            <div className="mt-4 rounded-2xl bg-slate-50 p-3 text-xs dark:bg-slate-950">
              <div className="flex justify-between">
                <span className="text-slate-500">Yearly Confirmed Duty ({year})</span>
                <span className="tabular-nums font-extrabold text-emerald-600 dark:text-emerald-400">
                  {yearlySummary.totalDuty} days
                </span>
              </div>
              <div className="mt-1 flex justify-between">
                <span className="text-slate-500">Yearly OFF / Leave</span>
                <span className="tabular-nums font-bold text-slate-700 dark:text-slate-300">
                  {yearlySummary.totalOffDays} OFF &bull; {yearlySummary.totalLeaveDays} Leave
                </span>
              </div>
            </div>
          </div>
        </section>

        {/* 7 Summary KPI Cards */}
        <section className="grid grid-cols-2 gap-3.5 sm:grid-cols-3 lg:grid-cols-7">
          {summaryCards.map((card) => {
            const Icon = card.icon;
            return (
              <div
                key={card.label}
                className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-md shadow-slate-900/5 transition hover:-translate-y-0.5 dark:border-slate-800 dark:bg-slate-900/90"
              >
                <div
                  className={`flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br ${card.color} text-white shadow`}
                >
                  <Icon className="h-4 w-4" />
                </div>
                <p className="mt-3 tabular-nums text-2xl font-extrabold text-slate-900 dark:text-white">
                  {card.value}
                </p>
                <p className="mt-0.5 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                  {card.label}
                </p>
              </div>
            );
          })}
        </section>

        {/* Pending Punches (Displayed Separately from Confirmed Attendance) */}
        {pendingRecords.length > 0 && (
          <section className="rounded-3xl border border-amber-300/80 bg-amber-50/70 p-5 dark:border-amber-800/70 dark:bg-amber-950/30">
            <div className="mb-3 flex items-center gap-2">
              <AlertTriangle className="h-5 w-5 text-amber-600 dark:text-amber-400" />
              <h2 className="text-sm font-bold text-amber-900 dark:text-amber-200">
                Pending Admin Approval ({pendingRecords.length})
              </h2>
            </div>
            <p className="mb-3 text-xs text-amber-800/80 dark:text-amber-300/80">
              Unapproved punches are shown separately and do not count in confirmed attendance until
              approved by an administrator.
            </p>
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
              {pendingRecords.map((p) => (
                <div
                  key={p.id}
                  className="rounded-2xl border border-amber-200 bg-white p-3.5 text-xs dark:border-amber-900/60 dark:bg-slate-900"
                >
                  <div className="flex items-center justify-between font-bold text-slate-900 dark:text-white">
                    <span>{p.duty_date}</span>
                    <span className="rounded-full bg-indigo-100 px-2 py-0.5 text-[10px] text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300">
                      {p.shift_code} Shift
                    </span>
                  </div>
                  <div className="mt-2 space-y-1 text-slate-600 dark:text-slate-400">
                    <p>
                      IN:{" "}
                      <strong className="text-slate-800 dark:text-slate-200">
                        {p.duty_in_status.toUpperCase()}
                      </strong>
                    </p>
                    <p>
                      OUT:{" "}
                      <strong className="text-slate-800 dark:text-slate-200">
                        {p.duty_out_at ? (p.duty_out_status ?? "pending").toUpperCase() : "Not punched"}
                      </strong>
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* Monthly Duty Attendance Table */}
        <section className="overflow-hidden rounded-3xl border border-slate-200/90 bg-white shadow-xl shadow-slate-900/5 dark:border-slate-800 dark:bg-slate-900/90">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-4 dark:border-slate-800">
            <div>
              <h2 className="text-base font-extrabold text-slate-900 dark:text-white">
                Monthly Duty Attendance &mdash; {MONTHS[month - 1]} {year}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Green = Confirmed Present &bull; Red = OFF Day &bull; Blue = Leave &bull; Orange =
                Missing Punch
              </p>
            </div>
            {monthlySummary.missingPunchDays > 0 && (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-orange-100 px-3 py-1 text-xs font-bold text-orange-800 dark:bg-orange-950 dark:text-orange-300">
                <Clock className="h-3.5 w-3.5" />
                {monthlySummary.missingPunchDays} Missing Punch Day(s)
              </span>
            )}
          </div>

          <div className="overflow-x-auto">
            <table className="w-full min-w-[540px] border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/90 text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:border-slate-800 dark:bg-slate-950/70 dark:text-slate-400">
                  <th className="px-4 py-3">Date</th>
                  <th className="px-4 py-3">Shift</th>
                  <th className="px-4 py-3">Duty IN</th>
                  <th className="px-4 py-3">Duty OUT</th>
                  <th className="px-4 py-3">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                {monthlyAttendance.map((row) => (
                  <tr
                    key={row.date}
                    className={`transition hover:bg-slate-50/80 dark:hover:bg-slate-800/40 ${
                      row.status === "OFF"
                        ? "bg-rose-50/40 dark:bg-rose-950/15"
                        : row.status === "Present"
                        ? "bg-emerald-50/30 dark:bg-emerald-950/10"
                        : ""
                    }`}
                  >
                    <td className="px-4 py-3 font-mono text-xs font-bold text-slate-900 dark:text-white">
                      {row.day}{" "}
                      <span className="font-sans font-normal text-slate-400">({row.weekday})</span>
                    </td>
                    <td className="px-4 py-3">
                      <span className="inline-flex rounded-lg bg-slate-100 px-2.5 py-0.5 text-xs font-bold text-slate-700 dark:bg-slate-800 dark:text-slate-200">
                        {row.shift}
                      </span>
                    </td>
                    <td className="tabular-nums px-4 py-3 text-xs font-semibold text-slate-800 dark:text-slate-200">
                      {row.dutyIn}
                    </td>
                    <td className="tabular-nums px-4 py-3 text-xs font-semibold text-slate-800 dark:text-slate-200">
                      {row.dutyOut}
                      {row.dutyOutNextDay && (
                        <span className="ml-1.5 rounded bg-pink-100 px-1.5 py-0.5 text-[10px] font-bold text-pink-700 dark:bg-pink-950 dark:text-pink-300">
                          +1d
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`inline-flex rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${statusBadge(
                          row.status
                        )}`}
                      >
                        {row.status}
                      </span>
                      {row.remarks && (
                        <p className="mt-0.5 text-[11px] text-slate-400">{row.remarks}</p>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </main>

      {/* Safety Pass Full-Screen Zoom Modal */}
      <SafetyPassModal
        open={safetyPassOpen}
        onClose={() => setSafetyPassOpen(false)}
        url={profile.safetyPass?.url ?? null}
        employeeName={profile.employeeName}
        spNumber={profile.spNumber}
        mimeType={profile.safetyPass?.mimeType}
      />

      {/* Biometric Consent Modal */}
      {bioModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-3xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-slate-800 dark:bg-slate-900">
            <h3 className="text-lg font-bold text-slate-900 dark:text-white">
              Biometric Consent Settings
            </h3>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              You are in full control of your biometric data. If you withdraw consent, your face
              profile is disabled and you can punch using Simple Punch (IN) and Manual SP Entry
              (OUT).
            </p>

            {profile.biometricConsent ? (
              <div className="mt-5 space-y-3">
                <div className="rounded-2xl bg-emerald-50 p-3.5 text-xs text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300">
                  Biometric Face Recognition Punch is currently <strong>Enabled</strong>.
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setBioModalOpen(false)}
                    className="flex-1 rounded-xl border border-slate-300 py-2.5 text-xs font-semibold text-slate-700 dark:border-slate-700 dark:text-slate-300"
                  >
                    Close
                  </button>
                  <button
                    type="button"
                    disabled={bioWorking}
                    onClick={() => void handleWithdrawConsent()}
                    className="flex-1 rounded-xl bg-rose-600 py-2.5 text-xs font-bold text-white hover:bg-rose-500 disabled:opacity-50"
                  >
                    {bioWorking ? "Updating..." : "Withdraw Consent"}
                  </button>
                </div>
              </div>
            ) : (
              <div className="mt-4 space-y-4">
                <FaceCameraCapture
                  actionLabel="Capture & Re-enable Biometrics"
                  onCaptured={(res) => void handleReEnrollFace(res.descriptor)}
                />
                <button
                  type="button"
                  onClick={() => setBioModalOpen(false)}
                  className="w-full rounded-xl border border-slate-300 py-2.5 text-xs font-semibold text-slate-700 dark:border-slate-700 dark:text-slate-300"
                >
                  Cancel
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
