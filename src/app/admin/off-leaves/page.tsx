"use client";

import React, { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Calendar, CalendarOff, Loader2, Plus, Trash2 } from "lucide-react";
import { AdminShell } from "@/components/AdminShell";

interface EmpOption {
  id: string;
  sp_number: string;
  employee_name: string;
}

interface OffRecord {
  id: string;
  off_date: string;
  reason: string | null;
  employees?: { sp_number: string; employee_name: string; designation: string };
}

interface LeaveRow {
  id: string;
  leave_date: string;
  leave_type: string;
  status: string;
  reason: string | null;
  employees?: { sp_number: string; employee_name: string; designation: string };
}

export default function AdminOffLeavesPage() {
  const router = useRouter();
  const now = new Date();
  const [tab, setTab] = useState<"off" | "leave">("off");
  const [year, setYear] = useState(now.getFullYear());
  const [month, setMonth] = useState(now.getMonth() + 1);

  const [employees, setEmployees] = useState<EmpOption[]>([]);
  const [offRecords, setOffRecords] = useState<OffRecord[]>([]);
  const [leaveRecords, setLeaveRecords] = useState<LeaveRow[]>([]);
  const [loading, setLoading] = useState(true);

  const [employeeId, setEmployeeId] = useState("");
  const [dateVal, setDateVal] = useState(now.toISOString().slice(0, 10));
  const [leaveType, setLeaveType] = useState("casual");
  const [reason, setReason] = useState("");
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [empRes, offRes, leaveRes] = await Promise.all([
        fetch("/api/admin/employees", { cache: "no-store" }),
        fetch(`/api/admin/off-days?year=${year}&month=${month}`, { cache: "no-store" }),
        fetch(`/api/admin/leaves?year=${year}&month=${month}`, { cache: "no-store" }),
      ]);
      if (empRes.status === 401 || empRes.status === 403) {
        router.push("/admin/login");
        return;
      }
      if (empRes.ok) {
        const ej = await empRes.json();
        setEmployees(ej.employees ?? []);
        if (!employeeId && ej.employees?.[0]?.id) setEmployeeId(ej.employees[0].id);
      }
      if (offRes.ok) {
        const oj = await offRes.json();
        setOffRecords(oj.records ?? []);
      }
      if (leaveRes.ok) {
        const lj = await leaveRes.json();
        setLeaveRecords(lj.records ?? []);
      }
    } finally {
      setLoading(false);
    }
  }, [year, month, router, employeeId]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!employeeId || !dateVal) return;
    setSaving(true);
    setMsg(null);
    try {
      const endpoint = tab === "off" ? "/api/admin/off-days" : "/api/admin/leaves";
      const body =
        tab === "off"
          ? { employeeId, offDate: dateVal, reason: reason || "Weekly OFF" }
          : { employeeId, leaveDate: dateVal, leaveType, status: "approved", reason };

      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const json = await res.json();
      setMsg(res.ok ? "Record saved successfully." : json.error ?? "Failed to save.");
      setReason("");
      await loadAll();
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    const endpoint = tab === "off" ? `/api/admin/off-days?id=${id}` : `/api/admin/leaves?id=${id}`;
    await fetch(endpoint, { method: "DELETE" });
    await loadAll();
  };

  return (
    <AdminShell
      title="OFF Days & Leave Management"
      subtitle="Manage employee OFF days and Leave records independently from absences"
    >
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex rounded-2xl border border-slate-200 bg-white p-1 dark:border-slate-800 dark:bg-slate-900">
            <button
              type="button"
              onClick={() => setTab("off")}
              className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold ${
                tab === "off" ? "bg-rose-600 text-white shadow" : "text-slate-600 dark:text-slate-400"
              }`}
            >
              <CalendarOff className="h-3.5 w-3.5" />
              OFF Days ({offRecords.length})
            </button>
            <button
              type="button"
              onClick={() => setTab("leave")}
              className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold ${
                tab === "leave" ? "bg-sky-600 text-white shadow" : "text-slate-600 dark:text-slate-400"
              }`}
            >
              <Calendar className="h-3.5 w-3.5" />
              Leave Records ({leaveRecords.length})
            </button>
          </div>

          <div className="flex gap-2">
            <select
              value={year}
              onChange={(e) => setYear(Number(e.target.value))}
              className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-bold dark:border-slate-700 dark:bg-slate-900 dark:text-white"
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
              className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-bold dark:border-slate-700 dark:bg-slate-900 dark:text-white"
            >
              {Array.from({ length: 12 }, (_, i) => i + 1).map((m) => (
                <option key={m} value={m}>
                  Month {String(m).padStart(2, "0")}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Add Record Form */}
        <form
          onSubmit={handleSave}
          className="rounded-3xl border border-slate-200/90 bg-white p-5 shadow-md dark:border-slate-800 dark:bg-slate-900"
        >
          <h2 className="mb-3 text-sm font-bold text-slate-900 dark:text-white">
            {tab === "off" ? "Add / Update Employee OFF Day" : "Add / Update Employee Leave Record"}
          </h2>
          {msg && (
            <div className="mb-3 rounded-xl bg-indigo-50 px-3 py-2 text-xs font-semibold text-indigo-800 dark:bg-indigo-950 dark:text-indigo-200">
              {msg}
            </div>
          )}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <select
              required
              value={employeeId}
              onChange={(e) => setEmployeeId(e.target.value)}
              className="rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-xs font-semibold dark:border-slate-700 dark:bg-slate-950 dark:text-white lg:col-span-2"
            >
              {employees.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.employee_name} ({e.sp_number})
                </option>
              ))}
            </select>
            <input
              type="date"
              required
              value={dateVal}
              onChange={(e) => setDateVal(e.target.value)}
              className="rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950 dark:text-white"
            />
            {tab === "leave" ? (
              <select
                value={leaveType}
                onChange={(e) => setLeaveType(e.target.value)}
                className="rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-xs capitalize dark:border-slate-700 dark:bg-slate-950 dark:text-white"
              >
                <option value="casual">Casual Leave</option>
                <option value="sick">Sick Leave</option>
                <option value="earned">Earned Leave</option>
                <option value="emergency">Emergency Leave</option>
                <option value="unpaid">Unpaid Leave</option>
                <option value="other">Other</option>
              </select>
            ) : (
              <input
                type="text"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="Reason (e.g., Weekly OFF)"
                className="rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950 dark:text-white"
              />
            )}
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-bold text-white shadow hover:bg-indigo-500 disabled:opacity-50"
            >
              <Plus className="h-4 w-4" />
              {saving ? "Saving..." : "Save Record"}
            </button>
          </div>
          {tab === "leave" && (
            <input
              type="text"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Optional leave remarks..."
              className="mt-3 w-full rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950 dark:text-white"
            />
          )}
        </form>

        {/* Records Table */}
        <div className="overflow-hidden rounded-3xl border border-slate-200/90 bg-white shadow-md dark:border-slate-800 dark:bg-slate-900">
          {loading ? (
            <div className="flex h-40 items-center justify-center">
              <Loader2 className="h-6 w-6 animate-spin text-indigo-600" />
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[600px] text-left text-xs">
                <thead className="border-b border-slate-200 bg-slate-50 text-[11px] font-bold uppercase text-slate-500 dark:border-slate-800 dark:bg-slate-950">
                  <tr>
                    <th className="px-4 py-3">Date</th>
                    <th className="px-4 py-3">Employee</th>
                    {tab === "leave" && <th className="px-4 py-3">Type</th>}
                    <th className="px-4 py-3">Reason</th>
                    <th className="px-4 py-3 text-right">Remove</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {tab === "off"
                    ? offRecords.map((r) => (
                        <tr key={r.id}>
                          <td className="px-4 py-3 font-mono font-bold text-rose-600 dark:text-rose-400">
                            {r.off_date}
                          </td>
                          <td className="px-4 py-3">
                            <p className="font-bold text-slate-900 dark:text-white">
                              {r.employees?.employee_name}
                            </p>
                            <p className="font-mono text-[11px] text-slate-500">
                              {r.employees?.sp_number}
                            </p>
                          </td>
                          <td className="px-4 py-3 text-slate-600 dark:text-slate-300">
                            {r.reason || "Weekly OFF"}
                          </td>
                          <td className="px-4 py-3 text-right">
                            <button
                              type="button"
                              onClick={() => void handleDelete(r.id)}
                              className="rounded-lg p-1.5 text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </td>
                        </tr>
                      ))
                    : leaveRecords.map((r) => (
                        <tr key={r.id}>
                          <td className="px-4 py-3 font-mono font-bold text-sky-600 dark:text-sky-400">
                            {r.leave_date}
                          </td>
                          <td className="px-4 py-3">
                            <p className="font-bold text-slate-900 dark:text-white">
                              {r.employees?.employee_name}
                            </p>
                            <p className="font-mono text-[11px] text-slate-500">
                              {r.employees?.sp_number}
                            </p>
                          </td>
                          <td className="px-4 py-3 capitalize font-semibold">{r.leave_type}</td>
                          <td className="px-4 py-3 text-slate-600 dark:text-slate-300">
                            {r.reason || "--"}
                          </td>
                          <td className="px-4 py-3 text-right">
                            <button
                              type="button"
                              onClick={() => void handleDelete(r.id)}
                              className="rounded-lg p-1.5 text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </td>
                        </tr>
                      ))}
                  {((tab === "off" && offRecords.length === 0) ||
                    (tab === "leave" && leaveRecords.length === 0)) && (
                    <tr>
                      <td colSpan={5} className="px-4 py-8 text-center text-slate-400">
                        No {tab === "off" ? "OFF day" : "leave"} records found for this month.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </AdminShell>
  );
}
