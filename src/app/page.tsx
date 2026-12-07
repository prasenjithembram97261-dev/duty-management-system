"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  Clock,
  Fingerprint,
  ShieldCheck,
  Sparkles,
  UserCheck,
  UserPlus,
} from "lucide-react";
import { ThemeToggleButton } from "@/components/ThemeProvider";

function getActiveShiftLabel(hour: number): string {
  if (hour >= 6 && hour < 14) return "A Shift Active (06:00 AM - 02:00 PM)";
  if (hour >= 14 && hour < 22) return "B Shift Active (02:00 PM - 10:00 PM)";
  return "C Shift Overnight Active (10:00 PM - 06:00 AM)";
}

export default function HomePage() {
  const [now, setNow] = useState<Date | null>(null);

  useEffect(() => {
    setNow(new Date());
    const timer = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);

  const timeString = now
    ? new Intl.DateTimeFormat("en-US", {
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
        hour12: true,
        timeZone: "Asia/Kolkata",
      }).format(now)
    : "--:--:--";

  const dateString = now
    ? new Intl.DateTimeFormat("en-IN", {
        weekday: "long",
        day: "2-digit",
        month: "long",
        year: "numeric",
        timeZone: "Asia/Kolkata",
      }).format(now)
    : "";

  const istHour = now
    ? Number(
        new Intl.DateTimeFormat("en-GB", {
          hour: "2-digit",
          hour12: false,
          timeZone: "Asia/Kolkata",
        }).format(now)
      )
    : 9;

  return (
    <div className="relative min-h-screen overflow-hidden bg-slate-50 dark:bg-[#060b16]">
      {/* Subtle ambient background gradients */}
      <div className="pointer-events-none fixed inset-0 overflow-hidden">
        <div className="absolute -left-24 -top-24 h-96 w-96 rounded-full bg-indigo-500/15 blur-3xl dark:bg-indigo-500/20" />
        <div className="absolute -bottom-24 -right-24 h-96 w-96 rounded-full bg-emerald-500/15 blur-3xl dark:bg-emerald-500/15" />
        <div className="absolute left-1/2 top-1/3 h-72 w-72 -translate-x-1/2 rounded-full bg-violet-500/10 blur-3xl" />
      </div>

      <div className="relative mx-auto flex min-h-screen max-w-6xl flex-col px-4 py-5 sm:px-6 lg:px-8">
        {/* Top Bar */}
        <header className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-gradient-to-br from-indigo-600 to-violet-600 text-white shadow-lg shadow-indigo-500/30">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <div>
              <p className="text-xs font-bold uppercase tracking-widest text-indigo-600 dark:text-indigo-400">
                Workforce Portal
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Verified Attendance &amp; Shift Suite
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <Link
              href="/employee/register"
              className="hidden items-center gap-1.5 rounded-xl border border-slate-200 bg-white/80 px-3.5 py-2 text-xs font-semibold text-slate-700 shadow-sm transition hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-200 dark:hover:bg-slate-700 sm:inline-flex"
            >
              <UserPlus className="h-3.5 w-3.5 text-indigo-500" />
              New Employee Registration
            </Link>
            <ThemeToggleButton />
          </div>
        </header>

        {/* Hero Section */}
        <main className="flex flex-1 flex-col items-center justify-center py-8 sm:py-12">
          <div className="mb-4 inline-flex items-center gap-2 rounded-full border border-indigo-200/80 bg-indigo-50/90 px-4 py-1.5 text-xs font-semibold text-indigo-700 shadow-sm dark:border-indigo-500/30 dark:bg-indigo-950/60 dark:text-indigo-300">
            <Sparkles className="h-3.5 w-3.5" />
            <span>{getActiveShiftLabel(istHour)}</span>
          </div>

          <h1 className="bg-gradient-to-r from-slate-900 via-indigo-900 to-slate-900 bg-clip-text text-center text-3xl font-extrabold tracking-tight text-transparent dark:from-white dark:via-indigo-200 dark:to-white sm:text-5xl">
            DUTY MANAGEMENT SYSTEM
          </h1>

          <p className="mt-3 max-w-2xl text-center text-sm text-slate-600 dark:text-slate-400 sm:text-base">
            Secure biometric &amp; Safety Pass verified duty recording, shift scheduling,
            admin approval workflows, and real-time monthly attendance tracking.
          </p>

          {/* Live Clock Pill */}
          <div className="mt-6 flex flex-wrap items-center justify-center gap-3 rounded-2xl border border-slate-200/80 bg-white/80 px-5 py-2.5 shadow-sm backdrop-blur dark:border-slate-800 dark:bg-slate-900/70">
            <div className="flex items-center gap-2 text-indigo-600 dark:text-indigo-400">
              <Clock className="h-4 w-4" />
              <span className="tabular-nums text-base font-bold">{timeString}</span>
            </div>
            <span className="hidden h-4 w-px bg-slate-200 dark:bg-slate-700 sm:inline-block" />
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              {dateString}
            </span>
          </div>

          {/* Three Main Floating Module Cards */}
          <div className="mt-10 grid w-full grid-cols-1 gap-5 md:grid-cols-3 lg:gap-6">
            {/* 1. DUTY ENTRY */}
            <Link
              href="/duty-entry"
              className="group relative flex flex-col justify-between overflow-hidden rounded-3xl border border-slate-200/90 bg-white/90 p-6 shadow-xl shadow-slate-900/5 transition-all duration-300 hover:-translate-y-1.5 hover:border-emerald-400/70 hover:shadow-2xl hover:shadow-emerald-500/15 dark:border-slate-800 dark:bg-slate-900/85 dark:shadow-black/40 sm:p-7"
            >
              <div className="absolute -right-8 -top-8 h-32 w-32 rounded-full bg-emerald-500/10 blur-2xl transition group-hover:bg-emerald-500/20" />
              <div>
                <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-emerald-500 to-teal-600 text-white shadow-lg shadow-emerald-500/30 transition-transform duration-300 group-hover:scale-105">
                  <Fingerprint className="h-7 w-7" />
                </div>
                <span className="mt-5 inline-block rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wider text-emerald-700 dark:bg-emerald-950/70 dark:text-emerald-300">
                  Module 01
                </span>
                <h2 className="mt-2 text-xl font-bold tracking-tight text-slate-900 dark:text-white">
                  DUTY ENTRY
                </h2>
                <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                  Record Duty IN &amp; Duty OUT via Face Recognition Punch, Simple Punch, or
                  verified SP Number entry with instant approval tracking.
                </p>
              </div>
              <div className="mt-6 flex items-center justify-between border-t border-slate-100 pt-4 text-sm font-semibold text-emerald-600 dark:border-slate-800 dark:text-emerald-400">
                <span>Open Duty Punch</span>
                <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
              </div>
            </Link>

            {/* 2. EMPLOYEE LOGIN */}
            <Link
              href="/employee/login"
              className="group relative flex flex-col justify-between overflow-hidden rounded-3xl border border-slate-200/90 bg-white/90 p-6 shadow-xl shadow-slate-900/5 transition-all duration-300 hover:-translate-y-1.5 hover:border-indigo-400/70 hover:shadow-2xl hover:shadow-indigo-500/15 dark:border-slate-800 dark:bg-slate-900/85 dark:shadow-black/40 sm:p-7"
            >
              <div className="absolute -right-8 -top-8 h-32 w-32 rounded-full bg-indigo-500/10 blur-2xl transition group-hover:bg-indigo-500/20" />
              <div>
                <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-indigo-600 to-blue-600 text-white shadow-lg shadow-indigo-500/30 transition-transform duration-300 group-hover:scale-105">
                  <UserCheck className="h-7 w-7" />
                </div>
                <span className="mt-5 inline-block rounded-full bg-indigo-50 px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wider text-indigo-700 dark:bg-indigo-950/70 dark:text-indigo-300">
                  Module 02
                </span>
                <h2 className="mt-2 text-xl font-bold tracking-tight text-slate-900 dark:text-white">
                  EMPLOYEE LOGIN
                </h2>
                <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                  Access your personal dashboard, Safety Pass document, shift statistics,
                  monthly &amp; yearly attendance table, and pending approvals.
                </p>
              </div>
              <div className="mt-6 flex items-center justify-between border-t border-slate-100 pt-4 text-sm font-semibold text-indigo-600 dark:border-slate-800 dark:text-indigo-400">
                <span>Employee Portal</span>
                <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
              </div>
            </Link>

            {/* 3. ADMIN LOGIN */}
            <Link
              href="/admin/login"
              className="group relative flex flex-col justify-between overflow-hidden rounded-3xl border border-slate-200/90 bg-white/90 p-6 shadow-xl shadow-slate-900/5 transition-all duration-300 hover:-translate-y-1.5 hover:border-violet-400/70 hover:shadow-2xl hover:shadow-violet-500/15 dark:border-slate-800 dark:bg-slate-900/85 dark:shadow-black/40 sm:p-7"
            >
              <div className="absolute -right-8 -top-8 h-32 w-32 rounded-full bg-violet-500/10 blur-2xl transition group-hover:bg-violet-500/20" />
              <div>
                <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-violet-600 to-fuchsia-600 text-white shadow-lg shadow-violet-500/30 transition-transform duration-300 group-hover:scale-105">
                  <ShieldCheck className="h-7 w-7" />
                </div>
                <span className="mt-5 inline-block rounded-full bg-violet-50 px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wider text-violet-700 dark:bg-violet-950/70 dark:text-violet-300">
                  Module 03
                </span>
                <h2 className="mt-2 text-xl font-bold tracking-tight text-slate-900 dark:text-white">
                  ADMIN LOGIN
                </h2>
                <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                  Manage pending duty approvals, all 246 master employees, A/B/C/G shift
                  allocations, OFF &amp; Leave records, and audit logs.
                </p>
              </div>
              <div className="mt-6 flex items-center justify-between border-t border-slate-100 pt-4 text-sm font-semibold text-violet-600 dark:border-slate-800 dark:text-violet-400">
                <span>Admin Control</span>
                <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
              </div>
            </Link>
          </div>

          {/* Mobile Quick Registration CTA */}
          <div className="mt-8 text-center">
            <p className="text-xs text-slate-500 dark:text-slate-400">
              First time on the portal?{" "}
              <Link
                href="/employee/register"
                className="font-semibold text-indigo-600 underline-offset-4 hover:underline dark:text-indigo-400"
              >
                Register with your Safety Pass (SP) Number &rarr;
              </Link>
            </p>
          </div>
        </main>

        {/* Footer */}
        <footer className="border-t border-slate-200/70 py-4 text-center text-xs text-slate-500 dark:border-slate-800/70 dark:text-slate-500">
          Duty Management System &bull; Shift A (06:00-14:00) &bull; Shift B (14:00-22:00) &bull;
          Shift C (22:00-06:00) &bull; Shift G (09:00-17:00)
        </footer>
      </div>
    </div>
  );
}
