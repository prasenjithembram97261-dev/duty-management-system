"use client";

import React, { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Clock, Loader2, Moon, Sun, Sunrise, Sunset } from "lucide-react";
import { AdminShell } from "@/components/AdminShell";
import type { Shift, ShiftCode } from "@/types/database";

interface ShiftEmployeeRow {
  id: string;
  sp_number: string;
  employee_name: string;
  designation: string;
  shift_code: ShiftCode;
  effective_from: string | null;
}

export default function AdminShiftsPage() {
  const router = useRouter();
  const now = new Date();
  const [year, setYear] = useState(now.getFullYear());
  const [month, setMonth] = useState(now.getMonth() + 1);
  const [shifts, setShifts] = useState<Shift[]>([]);
  const [shiftTotals, setShiftTotals] = useState<
    Record<ShiftCode, { assignedCount: number; monthlyApprovedDuties: number; yearlyApprovedDuties: number }>
  >({
    A: { assignedCount: 0, monthlyApprovedDuties: 0, yearlyApprovedDuties: 0 },
    B: { assignedCount: 0, monthlyApprovedDuties: 0, yearlyApprovedDuties: 0 },
    C: { assignedCount: 0, monthlyApprovedDuties: 0, yearlyApprovedDuties: 0 },
    G: { assignedCount: 0, monthlyApprovedDuties: 0, yearlyApprovedDuties: 0 },
  });
  const [employees, setEmployees] = useState<ShiftEmployeeRow[]>([]);
  const [search, setSearch] = useState("");
  const [selectedEmpIds, setSelectedEmpIds] = useState<Set<string>>(new Set());
  const [targetShiftId, setTargetShiftId] = useState("");
  const [effectiveFrom, setEffectiveFrom] = useState(now.toISOString().slice(0, 10));
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/admin/shifts?year=${year}&month=${month}`, { cache: "no-store" });
      if (res.status === 401 || res.status === 403) {
        router.push("/admin/login");
        return;
      }
      if (res.ok) {
        const json = await res.json();
        setShifts(json.shifts ?? []);
        setShiftTotals(json.shiftTotals ?? shiftTotals);
        setEmployees(json.employees ?? []);
        if (!targetShiftId && json.shifts?.[0]?.id) setTargetShiftId(json.shifts[0].id);
      }
    } finally {
      setLoading(false);
    }
  }, [year, month, router, targetShiftId]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleAssign = async () => {
    if (selectedEmpIds.size === 0 || !targetShiftId) return;
    setSaving(true);
    setMsg(null);
    try {
      const res = await fetch("/api/admin/shifts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          employeeIds: Array.from(selectedEmpIds),
          shiftId: targetShiftId,
          effectiveFrom,
        }),
      });
      const json = await res.json();
      setMsg(json.message ?? json.error ?? "Assigned.");
      setSelectedEmpIds(new Set());
      await loadData();
    } finally {
      setSaving(false);
    }
  };

  const icons: Record<ShiftCode, React.ElementType> = {
    A: Sunrise,
    B: Sunset,
    C: Moon,
    G: Sun,
  };

  const filtered = employees.filter((e) =>
    `${e.employee_name} ${e.sp_number} ${e.designation}`.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <AdminShell
      title="Shift Management"
      subtitle="Configure A, B, C (Overnight), and G shift allocations and attendance totals"
    >
      <div className="space-y-6">
        {/* Period Filter */}
        <div className="flex flex-wrap items-center gap-3">
          <select
            value={year}
            onChange={(e) => setYear(Number(e.target.value))}
            className="rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm font-bold dark:border-slate-700 dark:bg-slate-900 dark:text-white"
          >
            {[year - 1, year, year + 1].map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </select>
          <select
            value={month}
            onChange={(e) => setMonth(Number(e.target.value))}
            className="rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm font-bold dark:border-slate-700 dark:bg-slate-900 dark:text-white"
          >
            {Array.from({ length: 12 }, (_, i) => i + 1).map((m) => (
              <option key={m} value={m}>
                Month {String(m).padStart(2, "0")}
              </option>
            ))}
          </select>
        </div>

        {/* 4 Shift Schedule Cards */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {shifts.map((s) => {
            const Icon = icons[s.code] ?? Clock;
            const totals = shiftTotals[s.code];
            return (
              <div
                key={s.id}
                className="rounded-3xl border border-slate-200/90 bg-white p-5 shadow-md dark:border-slate-800 dark:bg-slate-900"
              >
                <div className="flex items-center justify-between">
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-600/10 text-indigo-600 dark:bg-indigo-500/20 dark:text-indigo-400">
                    <Icon className="h-5 w-5" />
                  </div>
                  {s.is_overnight && (
                    <span className="rounded-full bg-pink-100 px-2.5 py-0.5 text-[10px] font-bold text-pink-700 dark:bg-pink-950 dark:text-pink-300">
                      Overnight (+1d)
                    </span>
                  )}
                </div>
                <h2 className="mt-3 text-base font-extrabold text-slate-900 dark:text-white">
                  {s.name}
                </h2>
                <p className="text-xs text-slate-500">{s.description}</p>
                <div className="mt-4 space-y-1.5 border-t border-slate-100 pt-3 text-xs dark:border-slate-800">
                  <div className="flex justify-between">
                    <span className="text-slate-500">Assigned Staff</span>
                    <span className="tabular-nums font-extrabold text-slate-900 dark:text-white">
                      {totals.assignedCount}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">Monthly Approved</span>
                    <span className="tabular-nums font-bold text-emerald-600 dark:text-emerald-400">
                      {totals.monthlyApprovedDuties}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">Yearly Approved</span>
                    <span className="tabular-nums font-bold text-indigo-600 dark:text-indigo-400">
                      {totals.yearlyApprovedDuties}
                    </span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {/* Bulk / Individual Shift Assignment Bar */}
        <div className="rounded-3xl border border-slate-200/90 bg-white p-5 shadow-md dark:border-slate-800 dark:bg-slate-900">
          <h3 className="text-sm font-bold text-slate-900 dark:text-white">
            Assign / Change Employee Shift ({selectedEmpIds.size} selected)
          </h3>
          {msg && (
            <div className="mt-3 rounded-xl bg-indigo-50 px-3.5 py-2 text-xs font-semibold text-indigo-800 dark:bg-indigo-950 dark:text-indigo-200">
              {msg}
            </div>
          )}
          <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-4">
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter employees..."
              className="rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950 dark:text-white"
            />
            <select
              value={targetShiftId}
              onChange={(e) => setTargetShiftId(e.target.value)}
              className="rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-sm font-semibold dark:border-slate-700 dark:bg-slate-950 dark:text-white"
            >
              {shifts.map((s) => (
                <option key={s.id} value={s.id}>
                  Assign to {s.name}
                </option>
              ))}
            </select>
            <input
              type="date"
              value={effectiveFrom}
              onChange={(e) => setEffectiveFrom(e.target.value)}
              className="rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950 dark:text-white"
            />
            <button
              type="button"
              disabled={selectedEmpIds.size === 0 || saving}
              onClick={() => void handleAssign()}
              className="rounded-xl bg-indigo-600 px-4 py-2 text-xs font-bold text-white shadow hover:bg-indigo-500 disabled:opacity-50"
            >
              {saving ? "Assigning..." : "Apply Shift Change"}
            </button>
          </div>

          {loading ? (
            <div className="flex h-36 items-center justify-center">
              <Loader2 className="h-6 w-6 animate-spin text-indigo-600" />
            </div>
          ) : (
            <div className="mt-4 max-h-96 overflow-y-auto rounded-2xl border border-slate-200 dark:border-slate-800">
              <table className="w-full text-left text-xs">
                <thead className="sticky top-0 bg-slate-50 text-[11px] font-bold uppercase text-slate-500 dark:bg-slate-950">
                  <tr>
                    <th className="px-3 py-2.5">Select</th>
                    <th className="px-3 py-2.5">SP Number</th>
                    <th className="px-3 py-2.5">Employee Name</th>
                    <th className="px-3 py-2.5">Designation</th>
                    <th className="px-3 py-2.5">Current Shift</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {filtered.map((e) => (
                    <tr key={e.id}>
                      <td className="px-3 py-2.5">
                        <input
                          type="checkbox"
                          checked={selectedEmpIds.has(e.id)}
                          onChange={() => {
                            setSelectedEmpIds((prev) => {
                              const next = new Set(prev);
                              if (next.has(e.id)) next.delete(e.id);
                              else next.add(e.id);
                              return next;
                            });
                          }}
                          className="h-4 w-4 rounded text-indigo-600"
                        />
                      </td>
                      <td className="px-3 py-2.5 font-mono font-bold text-indigo-600 dark:text-indigo-400">
                        {e.sp_number}
                      </td>
                      <td className="px-3 py-2.5 font-bold text-slate-900 dark:text-white">
                        {e.employee_name}
                      </td>
                      <td className="px-3 py-2.5 text-slate-500">{e.designation}</td>
                      <td className="px-3 py-2.5">
                        <span className="rounded-lg bg-slate-100 px-2.5 py-0.5 font-bold dark:bg-slate-800">
                          {e.shift_code} Shift
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </AdminShell>
  );
}
