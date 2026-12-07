export type ShiftCode = "A" | "B" | "C" | "G";

export type PunchType = "DUTY_IN" | "DUTY_OUT";

export type DutyInMethod = "face_recognition" | "simple_punch" | "admin_manual";
export type DutyOutMethod = "face_recognition" | "manual_sp" | "admin_manual";

export type ApprovalStatus = "pending" | "approved" | "rejected";
export type OverallDutyStatus = "pending" | "approved" | "rejected" | "partial";

export type UserRole = "employee" | "admin" | "super_admin";
export type AdminRole = "super_admin" | "admin" | "approver";

export type LeaveType =
  | "casual"
  | "sick"
  | "earned"
  | "emergency"
  | "unpaid"
  | "other";

export interface Shift {
  id: string;
  code: ShiftCode;
  name: string;
  start_time: string;
  end_time: string;
  is_overnight: boolean;
  grace_minutes: number;
  description: string | null;
}

export interface Employee {
  id: string;
  sl_no: number | null;
  sp_number: string;
  employee_name: string;
  designation: string;
  default_shift_id: string | null;
  is_active: boolean;
  source_file: string;
  created_at: string;
  updated_at: string;
}

export interface UserAccount {
  id: string;
  employee_id: string | null;
  sp_number: string | null;
  role: UserRole;
  phone_number: string | null;
  profile_photo_path: string | null;
  is_active: boolean;
  biometric_consent: boolean;
  biometric_consent_at: string | null;
  biometric_withdrawn_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface AdminUser {
  id: string;
  user_id: string;
  email: string;
  full_name: string;
  admin_role: AdminRole;
  permissions: {
    approve_duty: boolean;
    manage_employees: boolean;
    manage_shifts: boolean;
    manage_leaves: boolean;
    view_audit_logs: boolean;
  };
  is_active: boolean;
  last_login_at: string | null;
}

export interface DutyEntry {
  id: string;
  employee_id: string;
  sp_number: string;
  employee_name: string;
  duty_date: string; // YYYY-MM-DD
  shift_id: string | null;
  shift_code: ShiftCode;
  is_overnight: boolean;
  duty_in_at: string;
  duty_in_method: DutyInMethod;
  duty_in_status: ApprovalStatus;
  duty_in_remarks: string | null;
  duty_in_photo_path: string | null;
  duty_in_confidence: number | null;
  duty_out_at: string | null;
  duty_out_date: string | null;
  duty_out_method: DutyOutMethod | null;
  duty_out_status: ApprovalStatus | null;
  duty_out_remarks: string | null;
  duty_out_photo_path: string | null;
  duty_out_confidence: number | null;
  overall_status: OverallDutyStatus;
  created_at: string;
  updated_at: string;
}

export interface DutyApprovalRecord {
  id: string;
  duty_entry_id: string;
  employee_id: string;
  punch_type: PunchType;
  punch_date: string;
  punch_time: string;
  punch_method: string;
  previous_status: ApprovalStatus;
  new_status: ApprovalStatus;
  reviewed_by: string | null;
  reviewed_at: string;
  remarks: string | null;
}

export interface OffDayRecord {
  id: string;
  employee_id: string;
  off_date: string; // YYYY-MM-DD
  reason: string | null;
  assigned_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface LeaveRecord {
  id: string;
  employee_id: string;
  leave_date: string; // YYYY-MM-DD
  leave_type: LeaveType;
  status: ApprovalStatus;
  reason: string | null;
  approved_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface SafetyPassRecord {
  id: string;
  employee_id: string;
  sp_number: string;
  storage_path: string;
  file_name: string | null;
  mime_type: string | null;
  valid_from: string | null;
  valid_until: string | null;
}

export interface AuditLogRecord {
  id: string;
  actor_user_id: string | null;
  actor_role: string;
  actor_name: string | null;
  action: string;
  entity_type: string;
  entity_id: string | null;
  old_values: Record<string, unknown> | null;
  new_values: Record<string, unknown> | null;
  ip_address: string | null;
  created_at: string;
}

export interface VerifiedEmployeeResult {
  employee_id: string;
  sp_number: string;
  employee_name: string;
  designation: string;
  is_active: boolean;
  is_registered: boolean;
  assigned_shift_code: ShiftCode;
}

export type DayAttendanceStatus =
  | "Present"
  | "OFF"
  | "Leave"
  | "Missing Punch"
  | "Pending"
  | "Rejected"
  | "Absent"
  | "Upcoming";

export interface MonthlyAttendanceRow {
  day: string; // "01".."31"
  date: string; // "YYYY-MM-DD"
  weekday: string;
  shift: ShiftCode | "OFF" | "LEAVE" | "--";
  dutyIn: string;
  dutyOut: string;
  dutyOutNextDay: boolean;
  status: DayAttendanceStatus;
  hasPendingPunch: boolean;
  pendingNote: string | null;
  remarks: string | null;
}

export interface AttendanceSummaryStats {
  totalDuty: number;
  aShiftDuty: number;
  bShiftDuty: number;
  cShiftDuty: number;
  gShiftDuty: number;
  totalOffDays: number;
  totalLeaveDays: number;
  missingPunchDays: number;
  pendingPunches: number;
}
