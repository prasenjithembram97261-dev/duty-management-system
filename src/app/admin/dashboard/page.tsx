"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Calendar,
  CalendarOff,
  CheckCircle2,
  Clock,
  Loader2,
  Moon,
  Sun,
  Sunrise,
  Sunset,
  UserCheck,
  Users,
} from "lucide-react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { AdminShell } from "@/components/AdminShell";

interface AdminDashboardData {
  today: string;
  admin: { fullName: string; email: string; role: string };
  kpis: {
    totalMasterEmployees: number;
    totalRegisteredEmployees: number;
    totalPresentToday: number;
    totalOffToday: number;
    totalLeaveToday: number;
    pendingDutyApprovals: number;
    aShiftEmployees: number;
    bShiftEmployees: number;
    cShiftEmployees: number;
    gShiftEmployees: number;
  };
  charts: {
    dailyTrend: Array<{
      date: string;
      present: number;
      pending: number;
      off: number;
      leave: number;
    }>;
    shiftDistribution: Array<{
      shift: string;
      code: string;
      employees: number;
      presentToday: number;
    }>;
  };
}

export default function AdminDashboardPage() {
  const router = useRouter();
  const [data, setData] = useState<AdminDashboardData | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    (async () => {
      try {
        const res = await fetch("/api/admin/dashboard", { cache: "no-store" });
        if (res.status === 401 || res.status === 403) {
          router.push("/admin/login");
          return;
        }
        if (res.ok) setData(await res.json());
      } finally {
        setLoading(false);
      }
    })();
  }, [router]);

  if (loading) {
    return (
      <AdminShell title="Admin Dashboard" subtitle="Loading live workforce analytics...">
        <div className="flex h-64 items-center justify-center">
          <Loader2 className="h-8 w-8 animate-spin text-indigo-600" />
        </div>
      </AdminShell>
    );
  }

  if (!data) return null;

  const { kpis, charts } = data;

  const kpiCards = [
    {
      label: "Registered Employees",
      sub: `of ${kpis.totalMasterEmployees} master records`,
      value: kpis.totalRegisteredEmployees,
      icon: UserCheck,
      gradient: "from-indigo-500 to-blue-600",
      href: "/admin/employees",
    },
    {
      label: "Present Today",
      sub: "Approved Duty IN",
      value: kpis.totalPresentToday,
      icon: CheckCircle2,
      gradient: "from-emerald-500 to-teal-600",
      href: "/admin/approvals",
    },
    {
      label: "OFF Today",
      sub: "Scheduled weekly OFF",
      value: kpis.totalOffToday,
      icon: CalendarOff,
      gradient: "from-rose-500 to-red-600",
      href: "/admin/off-leaves",
    },
    {
      label: "Leave Today",
      sub: "Approved leave",
      value: kpis.totalLeaveToday,
      icon: Calendar,
      gradient: "from-sky-500 to-cyan-600",
      href: "/admin/off-leaves",
    },
    {
      label: "Pending Approvals",
      sub: "Action required",
      value: kpis.pendingDutyApprovals,
      icon: Clock,
      gradient: "from-amber-500 to-orange-600",
      href: "/admin/approvals",
    },
    {
      label: "A Shift Employees",
      sub: "06:00 AM - 02:00 PM",
      value: kpis.aShiftEmployees,
      icon: Sunrise,
      gradient: "from-blue-500 to-indigo-600",
      href: "/admin/shifts",
    },
    {
      label: "B Shift Employees",
      sub: "02:00 PM - 10:00 PM",
      value: kpis.bShiftEmployees,
      icon: Sunset,
      gradient: "from-violet-500 to-purple-600",
      href: "/admin/shifts",
    },
    {
      label: "C Shift Employees",
      sub: "10:00 PM - 06:00 AM",
      value: kpis.cShiftEmployees,
      icon: Moon,
      gradient: "from-pink-500 to-rose-600",
      href: "/admin/shifts",
    },
    {
      label: "G Shift Employees",
      sub: "09:00 AM - 05:00 PM",
      value: kpis.gShiftEmployees,
      icon: Sun,
      gradient: "from-teal-500 to-emerald-600",
      href: "/admin/shifts",
    },
  ];

  return (
    <AdminShell
      title="Administration Dashboard"
      subtitle={`Welcome, ${data.admin.fullName} • Date: ${data.today}`}
    >
      <div className="space-y-6">
        {/* 9 KPI Cards */}
        <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {kpiCards.map((card) => {
            const Icon = card.icon;
            return (
              <Link
                key={card.label}
                href={card.href}
                className="group flex items-center justify-between rounded-2xl border border-slate-200/90 bg-white p-5 shadow-md shadow-slate-900/5 transition hover:-translate-y-0.5 hover:border-indigo-400/60 dark:border-slate-800 dark:bg-slate-900/90"
              >
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    {card.label}
                  </p>
                  <p className="mt-1.5 tabular-nums text-3xl font-extrabold text-slate-900 dark:text-white">
                    {card.value}
                  </p>
                  <p className="mt-0.5 text-[11px] text-slate-400">{card.sub}</p>
                </div>
                <div
                  className={`flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br ${card.gradient} text-white shadow-lg transition group-hover:scale-105`}
                >
                  <Icon className="h-6 w-6" />
                </div>
              </Link>
            );
          })}
        </section>

        {/* Graphical Charts */}
        <section className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <div className="rounded-3xl border border-slate-200/90 bg-white p-5 shadow-lg shadow-slate-900/5 dark:border-slate-800 dark:bg-slate-900/90">
            <div className="mb-4 flex items-center justify-between">
              <div>
                <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                  7-Day Attendance Trend
                </h2>
                <p className="text-xs text-slate-500">Approved Present vs Pending vs OFF/Leave</p>
              </div>
              <Users className="h-4 w-4 text-indigo-500" />
            </div>
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={charts.dailyTrend}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#334155" opacity={0.2} />
                  <XAxis dataKey="date" tick={{ fontSize: 11 }} />
                  <YAxis tick={{ fontSize: 11 }} allowDecimals={false} />
                  <Tooltip />
                  <Area
                    type="monotone"
                    dataKey="present"
                    name="Present"
                    stroke="#10b981"
                    fill="#10b981"
                    fillOpacity={0.25}
                    strokeWidth={2}
                  />
                  <Area
                    type="monotone"
                    dataKey="pending"
                    name="Pending"
                    stroke="#f59e0b"
                    fill="#f59e0b"
                    fillOpacity={0.2}
                    strokeWidth={2}
                  />
                  <Area
                    type="monotone"
                    dataKey="off"
                    name="OFF"
                    stroke="#f43f5e"
                    fill="#f43f5e"
                    fillOpacity={0.15}
                    strokeWidth={2}
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="rounded-3xl border border-slate-200/90 bg-white p-5 shadow-lg shadow-slate-900/5 dark:border-slate-800 dark:bg-slate-900/90">
            <div className="mb-4 flex items-center justify-between">
              <div>
                <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                  Shift-wise Workforce Allocation
                </h2>
                <p className="text-xs text-slate-500">Assigned employees vs present today</p>
              </div>
              <Clock className="h-4 w-4 text-violet-500" />
            </div>
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={charts.shiftDistribution}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#334155" opacity={0.2} />
                  <XAxis dataKey="shift" tick={{ fontSize: 11 }} />
                  <YAxis tick={{ fontSize: 11 }} allowDecimals={false} />
                  <Tooltip />
                  <Bar dataKey="employees" name="Assigned" fill="#6366f1" radius={[8, 8, 0, 0]} />
                  <Bar
                    dataKey="presentToday"
                    name="Present Today"
                    fill="#10b981"
                    radius={[8, 8, 0, 0]}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </section>
      </div>
    </AdminShell>
  );
}
