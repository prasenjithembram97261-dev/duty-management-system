"use client";

import React, { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Check,
  CheckCheck,
  Clock,
  History,
  Loader2,
  User,
  X,
} from "lucide-react";
import { AdminShell } from "@/components/AdminShell";
import { formatTime12h } from "@/lib/attendance";

interface PendingPunchItem {
  key: string;
  dutyEntryId: string;
  employeeId: string;
  employeeName: string;
  spNumber: string;
  designation: string;
  shiftCode: string;
  punchType: "DUTY_IN" | "DUTY_OUT";
  punchDate: string;
  punchTime: string;
  punchMethod: string;
  status: string;
  photoUrl: string | null;
  punchPhotoUrl: string | null;
  confidence: number | null;
}

interface ApprovalHistoryRow {
  id: string;
  punch_type: string;
  punch_date: string;
  punch_time: string;
  punch_method: string;
  previous_status: string;
  new_status: string;
  reviewed_at: string;
  remarks: string | null;
  employees?: { employee_name: string; sp_number: string; designation: string };
  admin_users?: { full_name: string };
}

export default function AdminApprovalsPage() {
  const router = useRouter();
  const [tab, setTab] = useState<"pending" | "history">("pending");
  const [pending, setPending] = useState<PendingPunchItem[]>([]);
  const [history, setHistory] = useState<ApprovalHistoryRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedKeys, setSelectedKeys] = useState<Set<string>>(new Set());
  const [processing, setProcessing] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  // Reject dialog
  const [rejectTarget, setRejectTarget] = useState<PendingPunchItem | null>(null);
  const [rejectRemarks, setRejectRemarks] = useState("");

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/admin/approvals", { cache: "no-store" });
      if (res.status === 401 || res.status === 403) {
        router.push("/admin/login");
        return;
      }
      if (res.ok) {
        const json = await res.json();
        setPending(json.pending ?? []);
        setHistory(json.history ?? []);
        setSelectedKeys(new Set());
      }
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const toggleSelect = (key: string) => {
    setSelectedKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const executeDecision = async (
    items: Array<{ dutyEntryId: string; punchType: "DUTY_IN" | "DUTY_OUT" }>,
    decision: "approved" | "rejected",
    remarks?: string
  ) => {
    setProcessing(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/admin/approvals", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ items, decision, remarks }),
      });
      const data = await res.json();
      setFeedback(data.message ?? data.error ?? "Updated.");
      setRejectTarget(null);
      setRejectRemarks("");
      await loadData();
    } finally {
      setProcessing(false);
    }
  };

  const handleBulkApprove = () => {
    const items = pending
      .filter((p) => selectedKeys.has(p.key))
      .map((p) => ({ dutyEntryId: p.dutyEntryId, punchType: p.punchType }));
    if (items.length === 0) return;
    void executeDecision(items, "approved");
  };

  return (
    <AdminShell
      title="Pending Duty Approvals"
      subtitle="Verify, approve, or reject employee Duty IN and Duty OUT punches"
    >
      <div className="space-y-5">
        {/* Top Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex rounded-2xl border border-slate-200 bg-white p-1 dark:border-slate-800 dark:bg-slate-900">
            <button
              type="button"
              onClick={() => setTab("pending")}
              className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold transition ${
                tab === "pending"
                  ? "bg-indigo-600 text-white shadow"
                  : "text-slate-600 dark:text-slate-400"
              }`}
            >
              <Clock className="h-3.5 w-3.5" />
              Pending Queue ({pending.length})
            </button>
            <button
              type="button"
              onClick={() => setTab("history")}
              className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold transition ${
                tab === "history"
                  ? "bg-indigo-600 text-white shadow"
                  : "text-slate-600 dark:text-slate-400"
              }`}
            >
              <History className="h-3.5 w-3.5" />
              Approval History ({history.length})
            </button>
          </div>

          {tab === "pending" && pending.length > 0 && (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  if (selectedKeys.size === pending.length) setSelectedKeys(new Set());
                  else setSelectedKeys(new Set(pending.map((p) => p.key)));
                }}
                className="rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
              >
                {selectedKeys.size === pending.length ? "Unselect All" : "Select All"}
              </button>
              <button
                type="button"
                disabled={selectedKeys.size === 0 || processing}
                onClick={handleBulkApprove}
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white shadow-sm transition hover:bg-emerald-500 disabled:opacity-50"
              >
                <CheckCheck className="h-4 w-4" />
                Approve Selected ({selectedKeys.size})
              </button>
            </div>
          )}
        </div>

        {feedback && (
          <div className="rounded-2xl border border-indigo-200 bg-indigo-50 px-4 py-3 text-xs font-semibold text-indigo-800 dark:border-indigo-800 dark:bg-indigo-950/60 dark:text-indigo-200">
            {feedback}
          </div>
        )}

        {loading ? (
          <div className="flex h-48 items-center justify-center">
            <Loader2 className="h-7 w-7 animate-spin text-indigo-600" />
          </div>
        ) : tab === "pending" ? (
          pending.length === 0 ? (
            <div className="rounded-3xl border border-slate-200 bg-white p-12 text-center dark:border-slate-800 dark:bg-slate-900">
              <CheckCheck className="mx-auto h-10 w-10 text-emerald-500" />
              <p className="mt-3 text-base font-bold text-slate-900 dark:text-white">
                All Caught Up!
              </p>
              <p className="mt-1 text-xs text-slate-500">
                There are no pending Duty IN or Duty OUT punches awaiting approval.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {pending.map((item) => {
                const checked = selectedKeys.has(item.key);
                const imgSrc = item.punchPhotoUrl ?? item.photoUrl;
                return (
                  <div
                    key={item.key}
                    className={`rounded-3xl border bg-white p-5 shadow-md transition dark:bg-slate-900 ${
                      checked
                        ? "border-indigo-500 ring-2 ring-indigo-500/20"
                        : "border-slate-200/90 dark:border-slate-800"
                    }`}
                  >
                    <div className="flex items-start gap-4">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleSelect(item.key)}
                        className="mt-1 h-4 w-4 rounded border-slate-300 text-indigo-600"
                      />

                      <div className="h-14 w-14 shrink-0 overflow-hidden rounded-2xl border border-slate-200 bg-slate-100 dark:border-slate-700 dark:bg-slate-800">
                        {imgSrc ? (
                          <img
                            src={imgSrc}
                            alt={item.employeeName}
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          <div className="flex h-full w-full items-center justify-center text-slate-400">
                            <User className="h-6 w-6" />
                          </div>
                        )}
                      </div>

                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <h3 className="truncate text-sm font-extrabold text-slate-900 dark:text-white">
                            {item.employeeName}
                          </h3>
                          <span
                            className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase ${
                              item.punchType === "DUTY_IN"
                                ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300"
                                : "bg-indigo-100 text-indigo-800 dark:bg-indigo-950 dark:text-indigo-300"
                            }`}
                          >
                            {item.punchType.replace("_", " ")}
                          </span>
                        </div>
                        <p className="font-mono text-xs font-semibold text-indigo-600 dark:text-indigo-400">
                          {item.spNumber}{" "}
                          <span className="font-sans font-normal text-slate-500">
                            &bull; {item.designation || "Staff"} &bull; {item.shiftCode} Shift
                          </span>
                        </p>

                        <div className="mt-3 grid grid-cols-2 gap-2 rounded-xl bg-slate-50 p-2.5 text-xs dark:bg-slate-950">
                          <div>
                            <span className="text-[10px] text-slate-400">Date &amp; Time</span>
                            <p className="tabular-nums font-bold text-slate-800 dark:text-slate-200">
                              {item.punchDate} &bull; {formatTime12h(item.punchTime)}
                            </p>
                          </div>
                          <div>
                            <span className="text-[10px] text-slate-400">Method</span>
                            <p className="font-semibold capitalize text-slate-800 dark:text-slate-200">
                              {item.punchMethod.replace("_", " ")}
                              {item.confidence ? ` (${Math.round(item.confidence * 100)}%)` : ""}
                            </p>
                          </div>
                        </div>

                        <div className="mt-3.5 flex gap-2">
                          <button
                            type="button"
                            disabled={processing}
                            onClick={() =>
                              void executeDecision(
                                [{ dutyEntryId: item.dutyEntryId, punchType: item.punchType }],
                                "approved"
                              )
                            }
                            className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-emerald-600 py-2 text-xs font-bold text-white shadow-sm transition hover:bg-emerald-500 disabled:opacity-50"
                          >
                            <Check className="h-4 w-4" />
                            Approve
                          </button>
                          <button
                            type="button"
                            disabled={processing}
                            onClick={() => {
                              setRejectTarget(item);
                              setRejectRemarks("");
                            }}
                            className="flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-rose-300 bg-rose-50 py-2 text-xs font-bold text-rose-700 transition hover:bg-rose-100 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300"
                          >
                            <X className="h-4 w-4" />
                            Reject
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )
        ) : (
          /* Approval History Table */
          <div className="overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-md dark:border-slate-800 dark:bg-slate-900">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[680px] text-left text-xs">
                <thead className="border-b border-slate-200 bg-slate-50 text-[11px] font-bold uppercase text-slate-500 dark:border-slate-800 dark:bg-slate-950">
                  <tr>
                    <th className="px-4 py-3">Employee</th>
                    <th className="px-4 py-3">Punch</th>
                    <th className="px-4 py-3">Decision</th>
                    <th className="px-4 py-3">Reviewed By</th>
                    <th className="px-4 py-3">Remarks</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {history.map((h) => (
                    <tr key={h.id}>
                      <td className="px-4 py-3">
                        <p className="font-bold text-slate-900 dark:text-white">
                          {h.employees?.employee_name ?? "Employee"}
                        </p>
                        <p className="font-mono text-[11px] text-slate-500">
                          {h.employees?.sp_number}
                        </p>
                      </td>
                      <td className="px-4 py-3">
                        <p className="font-semibold">{h.punch_type.replace("_", " ")}</p>
                        <p className="tabular-nums text-slate-500">
                          {h.punch_date} &bull; {formatTime12h(h.punch_time)}
                        </p>
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase ${
                            h.new_status === "approved"
                              ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300"
                              : "bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-300"
                          }`}
                        >
                          {h.previous_status} &rarr; {h.new_status}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <p className="font-semibold text-slate-800 dark:text-slate-200">
                          {h.admin_users?.full_name ?? "Admin"}
                        </p>
                        <p className="tabular-nums text-[11px] text-slate-400">
                          {new Date(h.reviewed_at).toLocaleString()}
                        </p>
                      </td>
                      <td className="px-4 py-3 text-slate-600 dark:text-slate-400">
                        {h.remarks || "--"}
                      </td>
                    </tr>
                  ))}
                  {history.length === 0 && (
                    <tr>
                      <td colSpan={5} className="px-4 py-8 text-center text-slate-400">
                        No approval decisions recorded yet.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>

      {/* Reject Modal */}
      {rejectTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-3xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-slate-800 dark:bg-slate-900">
            <h3 className="text-lg font-bold text-slate-900 dark:text-white">
              Reject {rejectTarget.punchType.replace("_", " ")} Punch
            </h3>
            <p className="mt-1 text-xs text-slate-500">
              {rejectTarget.employeeName} ({rejectTarget.spNumber}) &bull; {rejectTarget.punchDate}
            </p>
            <textarea
              rows={3}
              required
              value={rejectRemarks}
              onChange={(e) => setRejectRemarks(e.target.value)}
              placeholder="Enter mandatory rejection reason (e.g., Incorrect shift timing, unverified punch)..."
              className="mt-4 w-full rounded-2xl border border-slate-300 bg-slate-50 p-3 text-sm text-slate-900 outline-none focus:border-rose-500 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
            />
            <div className="mt-4 flex gap-2">
              <button
                type="button"
                onClick={() => setRejectTarget(null)}
                className="flex-1 rounded-xl border border-slate-300 py-2.5 text-xs font-semibold text-slate-700 dark:border-slate-700 dark:text-slate-300"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={processing || rejectRemarks.trim().length < 2}
                onClick={() =>
                  void executeDecision(
                    [{ dutyEntryId: rejectTarget.dutyEntryId, punchType: rejectTarget.punchType }],
                    "rejected",
                    rejectRemarks
                  )
                }
                className="flex-1 rounded-xl bg-rose-600 py-2.5 text-xs font-bold text-white hover:bg-rose-500 disabled:opacity-50"
              >
                Confirm Rejection
              </button>
            </div>
          </div>
        </div>
      )}
    </AdminShell>
  );
}
