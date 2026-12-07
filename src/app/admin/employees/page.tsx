"use client";

import React, { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  CheckCircle2,
  Edit3,
  KeyRound,
  Loader2,
  Search,
  ShieldCheck,
  Upload,
  User,
  X,
} from "lucide-react";
import { AdminShell } from "@/components/AdminShell";
import { SafetyPassModal } from "@/components/SafetyPassModal";
import { formatTime12h } from "@/lib/attendance";
import type { DutyEntry, Shift } from "@/types/database";

interface EmployeeListItem {
  id: string;
  sl_no: number | null;
  sp_number: string;
  employee_name: string;
  designation: string;
  is_active: boolean;
  shift_code: string;
  shift_id: string | null;
  is_registered: boolean;
  phone_number: string | null;
  has_safety_pass: boolean;
}

interface EmployeeDetailPayload {
  employee: {
    id: string;
    sp_number: string;
    employee_name: string;
    designation: string;
    is_active: boolean;
    default_shift_id: string | null;
  };
  account: {
    id: string;
    phone_number: string | null;
    is_active: boolean;
    biometric_consent: boolean;
  } | null;
  profilePhotoUrl: string | null;
  safetyPass: { url: string | null; file_name: string | null; mime_type: string | null } | null;
  duties: DutyEntry[];
  summary: {
    totalDuty: number;
    totalOffDays: number;
    totalLeaveDays: number;
    pendingPunches: number;
  };
  shifts: Shift[];
}

export default function AdminEmployeesPage() {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [shiftFilter, setShiftFilter] = useState("ALL");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [employees, setEmployees] = useState<EmployeeListItem[]>([]);
  const [shifts, setShifts] = useState<Shift[]>([]);
  const [totalMaster, setTotalMaster] = useState(0);
  const [loading, setLoading] = useState(true);

  // Selected Employee Detail Modal
  const [detail, setDetail] = useState<EmployeeDetailPayload | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [editName, setEditName] = useState("");
  const [editDesignation, setEditDesignation] = useState("");
  const [editPhone, setEditPhone] = useState("");
  const [editShiftId, setEditShiftId] = useState("");
  const [editActive, setEditActive] = useState(true);
  const [newPassword, setNewPassword] = useState("");
  const [saving, setSaving] = useState(false);
  const [modalMsg, setModalMsg] = useState<string | null>(null);
  const [viewPassOpen, setViewPassOpen] = useState(false);

  const loadList = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({
        q: query,
        shift: shiftFilter,
        status: statusFilter,
      });
      const res = await fetch(`/api/admin/employees?${params.toString()}`, { cache: "no-store" });
      if (res.status === 401 || res.status === 403) {
        router.push("/admin/login");
        return;
      }
      if (res.ok) {
        const json = await res.json();
        setEmployees(json.employees ?? []);
        setShifts(json.shifts ?? []);
        setTotalMaster(json.total ?? 0);
      }
    } finally {
      setLoading(false);
    }
  }, [query, shiftFilter, statusFilter, router]);

  useEffect(() => {
    const t = setTimeout(() => void loadList(), 250);
    return () => clearTimeout(t);
  }, [loadList]);

  const openDetail = async (id: string) => {
    setDetailLoading(true);
    setModalMsg(null);
    setNewPassword("");
    try {
      const res = await fetch(`/api/admin/employees/${id}`, { cache: "no-store" });
      if (res.ok) {
        const payload = (await res.json()) as EmployeeDetailPayload;
        setDetail(payload);
        setEditName(payload.employee.employee_name);
        setEditDesignation(payload.employee.designation);
        setEditPhone(payload.account?.phone_number ?? "");
        setEditShiftId(payload.employee.default_shift_id ?? "");
        setEditActive(payload.employee.is_active);
      }
    } finally {
      setDetailLoading(false);
    }
  };

  const handleSaveProfile = async () => {
    if (!detail) return;
    setSaving(true);
    setModalMsg(null);
    try {
      const res = await fetch(`/api/admin/employees/${detail.employee.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          employee_name: editName,
          designation: editDesignation,
          phone_number: editPhone,
          default_shift_id: editShiftId || undefined,
          is_active: editActive,
        }),
      });
      const json = await res.json();
      setModalMsg(json.message ?? json.error ?? "Updated.");
      await openDetail(detail.employee.id);
      void loadList();
    } finally {
      setSaving(false);
    }
  };

  const handleResetPassword = async () => {
    if (!detail || !newPassword) return;
    setSaving(true);
    setModalMsg(null);
    try {
      const res = await fetch(`/api/admin/employees/${detail.employee.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "reset_password", newPassword }),
      });
      const json = await res.json();
      setModalMsg(json.message ?? json.error ?? "Done.");
      if (res.ok) setNewPassword("");
    } finally {
      setSaving(false);
    }
  };

  const handleUploadAsset = async (
    uploadType: "profile_photo" | "safety_pass",
    file: File | undefined
  ) => {
    if (!detail || !file) return;
    setSaving(true);
    setModalMsg(null);
    try {
      const fd = new FormData();
      fd.append("uploadType", uploadType);
      fd.append("file", file);
      const res = await fetch(`/api/admin/employees/${detail.employee.id}`, {
        method: "PATCH",
        body: fd,
      });
      const json = await res.json();
      setModalMsg(res.ok ? `${uploadType.replace("_", " ")} uploaded successfully.` : json.error);
      await openDetail(detail.employee.id);
      void loadList();
    } finally {
      setSaving(false);
    }
  };

  const handleQuickApproveDuty = async (duty: DutyEntry) => {
    if (!detail) return;
    setSaving(true);
    try {
      const res = await fetch(`/api/admin/employees/${detail.employee.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "correct_duty",
          dutyEntryId: duty.id,
          approveNow: true,
          remarks: "Verified & approved by Admin in Employee Management",
        }),
      });
      const json = await res.json();
      setModalMsg(json.message ?? json.error ?? "Updated.");
      await openDetail(detail.employee.id);
    } finally {
      setSaving(false);
    }
  };

  return (
    <AdminShell
      title="Employee Management"
      subtitle={`Official Employee Master Directory (${totalMaster} employees from EMP master list.xlsx)`}
    >
      <div className="space-y-4">
        {/* Search & Filters */}
        <div className="grid grid-cols-1 gap-3 rounded-3xl border border-slate-200/90 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900 sm:grid-cols-4">
          <div className="relative sm:col-span-2">
            <Search className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-slate-400" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search by Name, SP Number, or Designation..."
              className="w-full rounded-xl border border-slate-300 bg-slate-50 py-2.5 pl-10 pr-4 text-sm outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
            />
          </div>
          <select
            value={shiftFilter}
            onChange={(e) => setShiftFilter(e.target.value)}
            className="rounded-xl border border-slate-300 bg-slate-50 px-3 py-2.5 text-sm font-semibold dark:border-slate-700 dark:bg-slate-950 dark:text-white"
          >
            <option value="ALL">All Shifts</option>
            <option value="A">A Shift</option>
            <option value="B">B Shift</option>
            <option value="C">C Shift</option>
            <option value="G">G Shift</option>
          </select>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="rounded-xl border border-slate-300 bg-slate-50 px-3 py-2.5 text-sm font-semibold dark:border-slate-700 dark:bg-slate-950 dark:text-white"
          >
            <option value="ALL">All Statuses</option>
            <option value="REGISTERED">Registered</option>
            <option value="UNREGISTERED">Not Registered</option>
            <option value="ACTIVE">Active</option>
            <option value="INACTIVE">Deactivated</option>
          </select>
        </div>

        {/* Employee Table */}
        <div className="overflow-hidden rounded-3xl border border-slate-200/90 bg-white shadow-md dark:border-slate-800 dark:bg-slate-900">
          {loading ? (
            <div className="flex h-48 items-center justify-center">
              <Loader2 className="h-7 w-7 animate-spin text-indigo-600" />
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[700px] text-left text-xs">
                <thead className="border-b border-slate-200 bg-slate-50 text-[11px] font-bold uppercase text-slate-500 dark:border-slate-800 dark:bg-slate-950">
                  <tr>
                    <th className="px-4 py-3">SL</th>
                    <th className="px-4 py-3">SP Number</th>
                    <th className="px-4 py-3">Employee Name</th>
                    <th className="px-4 py-3">Designation</th>
                    <th className="px-4 py-3">Shift</th>
                    <th className="px-4 py-3">Account</th>
                    <th className="px-4 py-3 text-right">Manage</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {employees.map((e) => (
                    <tr
                      key={e.id}
                      className="transition hover:bg-slate-50/80 dark:hover:bg-slate-800/40"
                    >
                      <td className="px-4 py-3 tabular-nums text-slate-400">{e.sl_no ?? "--"}</td>
                      <td className="px-4 py-3 font-mono font-bold text-indigo-600 dark:text-indigo-400">
                        {e.sp_number}
                      </td>
                      <td className="px-4 py-3 font-bold text-slate-900 dark:text-white">
                        {e.employee_name}
                      </td>
                      <td className="px-4 py-3 text-slate-600 dark:text-slate-300">
                        {e.designation || "--"}
                      </td>
                      <td className="px-4 py-3">
                        <span className="rounded-lg bg-slate-100 px-2 py-0.5 font-bold text-slate-700 dark:bg-slate-800 dark:text-slate-200">
                          {e.shift_code}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex flex-wrap gap-1">
                          <span
                            className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                              e.is_registered
                                ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300"
                                : "bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400"
                            }`}
                          >
                            {e.is_registered ? "Registered" : "Pending Reg"}
                          </span>
                          {!e.is_active && (
                            <span className="rounded-full bg-rose-100 px-2 py-0.5 text-[10px] font-bold text-rose-700">
                              Inactive
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <button
                          type="button"
                          onClick={() => void openDetail(e.id)}
                          className="inline-flex items-center gap-1 rounded-xl bg-indigo-50 px-3 py-1.5 text-xs font-bold text-indigo-700 transition hover:bg-indigo-100 dark:bg-indigo-950/60 dark:text-indigo-300"
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                          Manage
                        </button>
                      </td>
                    </tr>
                  ))}
                  {employees.length === 0 && (
                    <tr>
                      <td colSpan={7} className="px-4 py-8 text-center text-slate-400">
                        No matching employees found.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {/* Employee Detail Management Modal */}
      {(detail || detailLoading) && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-3 backdrop-blur-sm sm:p-6"
          role="dialog"
          aria-modal="true"
        >
          <div className="max-h-[90vh] w-full max-w-3xl overflow-y-auto rounded-3xl border border-slate-200 bg-white p-5 shadow-2xl dark:border-slate-800 dark:bg-slate-900 sm:p-6">
            {detailLoading || !detail ? (
              <div className="flex h-48 items-center justify-center">
                <Loader2 className="h-8 w-8 animate-spin text-indigo-600" />
              </div>
            ) : (
              <div className="space-y-5">
                <div className="flex items-start justify-between border-b border-slate-200 pb-4 dark:border-slate-800">
                  <div className="flex items-center gap-3.5">
                    <div className="h-14 w-14 overflow-hidden rounded-2xl border border-slate-200 bg-slate-100 dark:border-slate-700 dark:bg-slate-800">
                      {detail.profilePhotoUrl ? (
                        <img
                          src={detail.profilePhotoUrl}
                          alt={detail.employee.employee_name}
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <div className="flex h-full w-full items-center justify-center text-slate-400">
                          <User className="h-7 w-7" />
                        </div>
                      )}
                    </div>
                    <div>
                      <h2 className="text-lg font-extrabold text-slate-900 dark:text-white">
                        {detail.employee.employee_name}
                      </h2>
                      <p className="font-mono text-xs font-bold text-indigo-600 dark:text-indigo-400">
                        {detail.employee.sp_number}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setDetail(null)}
                    className="rounded-xl p-2 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    <X className="h-5 w-5" />
                  </button>
                </div>

                {modalMsg && (
                  <div className="rounded-2xl border border-indigo-200 bg-indigo-50 px-4 py-2.5 text-xs font-semibold text-indigo-800 dark:border-indigo-800 dark:bg-indigo-950/60 dark:text-indigo-200">
                    {modalMsg}
                  </div>
                )}

                {/* Attendance Summary Strip */}
                <div className="grid grid-cols-4 gap-2 text-center">
                  <div className="rounded-2xl bg-emerald-50 p-3 dark:bg-emerald-950/40">
                    <p className="tabular-nums text-lg font-extrabold text-emerald-700 dark:text-emerald-300">
                      {detail.summary.totalDuty}
                    </p>
                    <p className="text-[10px] font-semibold text-slate-500">Confirmed Duty</p>
                  </div>
                  <div className="rounded-2xl bg-rose-50 p-3 dark:bg-rose-950/40">
                    <p className="tabular-nums text-lg font-extrabold text-rose-700 dark:text-rose-300">
                      {detail.summary.totalOffDays}
                    </p>
                    <p className="text-[10px] font-semibold text-slate-500">OFF Days</p>
                  </div>
                  <div className="rounded-2xl bg-sky-50 p-3 dark:bg-sky-950/40">
                    <p className="tabular-nums text-lg font-extrabold text-sky-700 dark:text-sky-300">
                      {detail.summary.totalLeaveDays}
                    </p>
                    <p className="text-[10px] font-semibold text-slate-500">Leave Days</p>
                  </div>
                  <div className="rounded-2xl bg-amber-50 p-3 dark:bg-amber-950/40">
                    <p className="tabular-nums text-lg font-extrabold text-amber-700 dark:text-amber-300">
                      {detail.summary.pendingPunches}
                    </p>
                    <p className="text-[10px] font-semibold text-slate-500">Pending</p>
                  </div>
                </div>

                {/* Edit Employee Fields */}
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-[11px] font-bold text-slate-500">
                      Employee Name
                    </label>
                    <input
                      type="text"
                      value={editName}
                      onChange={(e) => setEditName(e.target.value)}
                      className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] font-bold text-slate-500">
                      Designation
                    </label>
                    <input
                      type="text"
                      value={editDesignation}
                      onChange={(e) => setEditDesignation(e.target.value)}
                      className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] font-bold text-slate-500">
                      Phone Number
                    </label>
                    <input
                      type="tel"
                      value={editPhone}
                      onChange={(e) => setEditPhone(e.target.value)}
                      className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] font-bold text-slate-500">
                      Assigned Shift
                    </label>
                    <select
                      value={editShiftId}
                      onChange={(e) => setEditShiftId(e.target.value)}
                      className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                    >
                      {shifts.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name} ({s.start_time.slice(0, 5)} - {s.end_time.slice(0, 5)})
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3">
                  <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-bold text-slate-700 dark:text-slate-300">
                    <input
                      type="checkbox"
                      checked={editActive}
                      onChange={(e) => setEditActive(e.target.checked)}
                      className="h-4 w-4 rounded text-indigo-600"
                    />
                    Employee Account Active
                  </label>
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => void handleSaveProfile()}
                    className="rounded-xl bg-indigo-600 px-5 py-2 text-xs font-bold text-white shadow hover:bg-indigo-500 disabled:opacity-50"
                  >
                    {saving ? "Saving..." : "Save Employee Changes"}
                  </button>
                </div>

                {/* Documents & Uploads */}
                <div className="flex flex-wrap gap-2 border-t border-slate-200 pt-4 dark:border-slate-800">
                  <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-slate-300 bg-slate-50 px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
                    <Upload className="h-3.5 w-3.5" />
                    Upload Safety Pass
                    <input
                      type="file"
                      accept="image/*,application/pdf"
                      className="hidden"
                      onChange={(e) => void handleUploadAsset("safety_pass", e.target.files?.[0])}
                    />
                  </label>
                  <button
                    type="button"
                    onClick={() => setViewPassOpen(true)}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-emerald-500"
                  >
                    <ShieldCheck className="h-3.5 w-3.5" />
                    View Safety Pass
                  </button>
                  {detail.account && (
                    <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-slate-300 bg-slate-50 px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
                      <Upload className="h-3.5 w-3.5" />
                      Update Profile Photo
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={(e) =>
                          void handleUploadAsset("profile_photo", e.target.files?.[0])
                        }
                      />
                    </label>
                  )}
                </div>

                {/* Secure Password Reset */}
                {detail.account && (
                  <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-950">
                    <p className="mb-2 flex items-center gap-1.5 text-xs font-bold text-slate-700 dark:text-slate-300">
                      <KeyRound className="h-3.5 w-3.5 text-amber-500" />
                      Securely Reset Employee Password
                    </p>
                    <div className="flex gap-2">
                      <input
                        type="password"
                        value={newPassword}
                        onChange={(e) => setNewPassword(e.target.value)}
                        placeholder="New strong password (min 8 chars, A-z, 0-9)"
                        className="flex-1 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                      />
                      <button
                        type="button"
                        disabled={saving || newPassword.length < 8}
                        onClick={() => void handleResetPassword()}
                        className="rounded-xl bg-amber-600 px-4 py-2 text-xs font-bold text-white hover:bg-amber-500 disabled:opacity-50"
                      >
                        Reset
                      </button>
                    </div>
                  </div>
                )}

                {/* Recent Duty History */}
                <div className="border-t border-slate-200 pt-4 dark:border-slate-800">
                  <h3 className="mb-2 text-xs font-bold uppercase tracking-wider text-slate-500">
                    Recent Duty History ({detail.duties.length})
                  </h3>
                  <div className="max-h-48 overflow-y-auto rounded-2xl border border-slate-200 dark:border-slate-800">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-slate-50 text-[10px] font-bold uppercase text-slate-500 dark:bg-slate-950">
                        <tr>
                          <th className="px-3 py-2">Date</th>
                          <th className="px-3 py-2">Shift</th>
                          <th className="px-3 py-2">IN</th>
                          <th className="px-3 py-2">OUT</th>
                          <th className="px-3 py-2">Status</th>
                          <th className="px-3 py-2 text-right">Action</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {detail.duties.map((d) => (
                          <tr key={d.id}>
                            <td className="px-3 py-2 font-mono">{d.duty_date}</td>
                            <td className="px-3 py-2 font-bold">{d.shift_code}</td>
                            <td className="px-3 py-2">{formatTime12h(d.duty_in_at)}</td>
                            <td className="px-3 py-2">{formatTime12h(d.duty_out_at)}</td>
                            <td className="px-3 py-2 capitalize">{d.overall_status}</td>
                            <td className="px-3 py-2 text-right">
                              {d.overall_status !== "approved" && (
                                <button
                                  type="button"
                                  onClick={() => void handleQuickApproveDuty(d)}
                                  className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2 py-1 text-[10px] font-bold text-white"
                                >
                                  <CheckCircle2 className="h-3 w-3" />
                                  Approve
                                </button>
                              )}
                            </td>
                          </tr>
                        ))}
                        {detail.duties.length === 0 && (
                          <tr>
                            <td colSpan={6} className="px-3 py-6 text-center text-slate-400">
                              No duty entries recorded yet.
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {detail && (
        <SafetyPassModal
          open={viewPassOpen}
          onClose={() => setViewPassOpen(false)}
          url={detail.safetyPass?.url ?? null}
          employeeName={detail.employee.employee_name}
          spNumber={detail.employee.sp_number}
          mimeType={detail.safetyPass?.mime_type}
        />
      )}
    </AdminShell>
  );
}
