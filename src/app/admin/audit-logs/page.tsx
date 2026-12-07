"use client";

import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { FileClock, Loader2 } from "lucide-react";
import { AdminShell } from "@/components/AdminShell";
import type { AuditLogRecord } from "@/types/database";

export default function AdminAuditLogsPage() {
  const router = useRouter();
  const [entity, setEntity] = useState("");
  const [logs, setLogs] = useState<AuditLogRecord[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    (async () => {
      setLoading(true);
      try {
        const url = entity
          ? `/api/admin/audit-logs?entity=${encodeURIComponent(entity)}`
          : "/api/admin/audit-logs";
        const res = await fetch(url, { cache: "no-store" });
        if (res.status === 401 || res.status === 403) {
          router.push("/admin/login");
          return;
        }
        if (res.ok) {
          const json = await res.json();
          setLogs(json.logs ?? []);
        }
      } finally {
        setLoading(false);
      }
    })();
  }, [entity, router]);

  return (
    <AdminShell
      title="Audit Logs"
      subtitle="Immutable trail of all administrative updates, approvals, and security events"
    >
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-500">
            <FileClock className="h-4 w-4 text-indigo-500" />
            Showing {logs.length} most recent audit events
          </div>
          <select
            value={entity}
            onChange={(e) => setEntity(e.target.value)}
            className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold dark:border-slate-700 dark:bg-slate-900 dark:text-white"
          >
            <option value="">All Entities</option>
            <option value="duty_entries">Duty Entries &amp; Approvals</option>
            <option value="employees">Employees</option>
            <option value="shift_allocations">Shift Allocations</option>
            <option value="off_day_records">OFF Days</option>
            <option value="leave_records">Leave Records</option>
            <option value="user_accounts">Accounts &amp; Passwords</option>
            <option value="safety_passes">Safety Passes</option>
          </select>
        </div>

        <div className="overflow-hidden rounded-3xl border border-slate-200/90 bg-white shadow-md dark:border-slate-800 dark:bg-slate-900">
          {loading ? (
            <div className="flex h-48 items-center justify-center">
              <Loader2 className="h-6 w-6 animate-spin text-indigo-600" />
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[680px] text-left text-xs">
                <thead className="border-b border-slate-200 bg-slate-50 text-[11px] font-bold uppercase text-slate-500 dark:border-slate-800 dark:bg-slate-950">
                  <tr>
                    <th className="px-4 py-3">Timestamp</th>
                    <th className="px-4 py-3">Actor</th>
                    <th className="px-4 py-3">Action</th>
                    <th className="px-4 py-3">Entity</th>
                    <th className="px-4 py-3">Details</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {logs.map((l) => (
                    <tr key={l.id}>
                      <td className="whitespace-nowrap px-4 py-3 tabular-nums text-slate-500">
                        {new Date(l.created_at).toLocaleString()}
                      </td>
                      <td className="px-4 py-3">
                        <p className="font-bold text-slate-900 dark:text-white">
                          {l.actor_name ?? "System"}
                        </p>
                        <p className="text-[10px] uppercase text-slate-400">{l.actor_role}</p>
                      </td>
                      <td className="px-4 py-3">
                        <span className="rounded-lg bg-indigo-50 px-2 py-0.5 font-mono text-[10px] font-bold text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300">
                          {l.action}
                        </span>
                      </td>
                      <td className="px-4 py-3 font-mono text-slate-500">{l.entity_type}</td>
                      <td className="max-w-xs truncate px-4 py-3 font-mono text-[11px] text-slate-500">
                        {l.new_values ? JSON.stringify(l.new_values) : "--"}
                      </td>
                    </tr>
                  ))}
                  {logs.length === 0 && (
                    <tr>
                      <td colSpan={5} className="px-4 py-8 text-center text-slate-400">
                        No audit events recorded yet.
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
