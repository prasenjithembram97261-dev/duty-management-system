-- ============================================================================
-- Professional Duty Management System - Initial Database Schema Migration
-- Migration: 0001_initial_schema.sql
-- Normalized 13-table schema with strict RLS, triggers, and atomic RPCs
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- ============================================================================
-- HELPER TRIGGER FUNCTIONS
-- ============================================================================

CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.normalize_sp_number()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW.sp_number IS NOT NULL THEN
    NEW.sp_number = UPPER(TRIM(NEW.sp_number));
  END IF;
  RETURN NEW;
END;
$$;

-- ============================================================================
-- 1. SHIFTS
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.shifts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code TEXT NOT NULL UNIQUE CHECK (code IN ('A', 'B', 'C', 'G')),
  name TEXT NOT NULL,
  start_time TIME NOT NULL,
  end_time TIME NOT NULL,
  is_overnight BOOLEAN NOT NULL DEFAULT FALSE,
  grace_minutes INTEGER NOT NULL DEFAULT 30,
  description TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TRIGGER trg_shifts_updated_at
  BEFORE UPDATE ON public.shifts
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

INSERT INTO public.shifts (code, name, start_time, end_time, is_overnight, description)
VALUES
  ('A', 'A Shift', '06:00:00', '14:00:00', FALSE, 'Morning Shift (06:00 AM - 02:00 PM)'),
  ('B', 'B Shift', '14:00:00', '22:00:00', FALSE, 'Afternoon/Evening Shift (02:00 PM - 10:00 PM)'),
  ('C', 'C Shift', '22:00:00', '06:00:00', TRUE,  'Night Overnight Shift (10:00 PM - 06:00 AM next day)'),
  ('G', 'G Shift', '09:00:00', '17:00:00', FALSE, 'General Shift (09:00 AM - 05:00 PM)')
ON CONFLICT (code) DO UPDATE SET
  name = EXCLUDED.name,
  start_time = EXCLUDED.start_time,
  end_time = EXCLUDED.end_time,
  is_overnight = EXCLUDED.is_overnight,
  description = EXCLUDED.description;

-- ============================================================================
-- 2. EMPLOYEES (Official Master List from EMP master list.xlsx)
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.employees (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  sl_no INTEGER,
  sp_number TEXT NOT NULL UNIQUE CHECK (sp_number = UPPER(TRIM(sp_number)) AND LENGTH(sp_number) > 0),
  employee_name TEXT NOT NULL CHECK (LENGTH(TRIM(employee_name)) > 0),
  designation TEXT NOT NULL DEFAULT '',
  default_shift_id UUID REFERENCES public.shifts(id) ON DELETE SET NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  source_file TEXT NOT NULL DEFAULT 'EMP master list.xlsx',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_employees_sp_number ON public.employees(sp_number);
CREATE INDEX IF NOT EXISTS idx_employees_name ON public.employees(LOWER(employee_name));
CREATE INDEX IF NOT EXISTS idx_employees_default_shift ON public.employees(default_shift_id);

CREATE TRIGGER trg_employees_normalize_sp
  BEFORE INSERT OR UPDATE ON public.employees
  FOR EACH ROW EXECUTE FUNCTION public.normalize_sp_number();

CREATE TRIGGER trg_employees_updated_at
  BEFORE UPDATE ON public.employees
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ============================================================================
-- 3. ADMIN_USERS
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.admin_users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL UNIQUE REFERENCES auth.users(id) ON DELETE CASCADE,
  email TEXT NOT NULL UNIQUE,
  full_name TEXT NOT NULL,
  admin_role TEXT NOT NULL DEFAULT 'admin' CHECK (admin_role IN ('super_admin', 'admin', 'approver')),
  permissions JSONB NOT NULL DEFAULT '{
    "approve_duty": true,
    "manage_employees": true,
    "manage_shifts": true,
    "manage_leaves": true,
    "view_audit_logs": true
  }'::jsonb,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  last_login_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_admin_users_user_id ON public.admin_users(user_id);

CREATE TRIGGER trg_admin_users_updated_at
  BEFORE UPDATE ON public.admin_users
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- Security definer helper for RLS admin checks (avoids infinite recursion)
CREATE OR REPLACE FUNCTION public.is_active_admin(p_uid UUID DEFAULT auth.uid())
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.admin_users
    WHERE user_id = p_uid
      AND is_active = TRUE
  );
$$;

-- ============================================================================
-- 4. USER_ACCOUNTS
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.user_accounts (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  employee_id UUID UNIQUE REFERENCES public.employees(id) ON DELETE SET NULL,
  sp_number TEXT UNIQUE,
  role TEXT NOT NULL DEFAULT 'employee' CHECK (role IN ('employee', 'admin', 'super_admin')),
  phone_number TEXT,
  profile_photo_path TEXT,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  biometric_consent BOOLEAN NOT NULL DEFAULT FALSE,
  biometric_consent_at TIMESTAMPTZ,
  biometric_withdrawn_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_user_accounts_employee_id ON public.user_accounts(employee_id);
CREATE INDEX IF NOT EXISTS idx_user_accounts_sp_number ON public.user_accounts(sp_number);

CREATE TRIGGER trg_user_accounts_normalize_sp
  BEFORE INSERT OR UPDATE ON public.user_accounts
  FOR EACH ROW EXECUTE FUNCTION public.normalize_sp_number();

CREATE TRIGGER trg_user_accounts_updated_at
  BEFORE UPDATE ON public.user_accounts
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- Helper: get employee_id for current logged-in user
CREATE OR REPLACE FUNCTION public.current_employee_id()
RETURNS UUID
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT employee_id
  FROM public.user_accounts
  WHERE id = auth.uid()
    AND is_active = TRUE
  LIMIT 1;
$$;

-- ============================================================================
-- 5. EMPLOYEE_REGISTRATIONS
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.employee_registrations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  employee_id UUID NOT NULL UNIQUE REFERENCES public.employees(id) ON DELETE CASCADE,
  user_id UUID NOT NULL UNIQUE REFERENCES public.user_accounts(id) ON DELETE CASCADE,
  sp_number TEXT NOT NULL UNIQUE,
  phone_number TEXT NOT NULL,
  biometric_consent_given BOOLEAN NOT NULL DEFAULT FALSE,
  biometric_consent_timestamp TIMESTAMPTZ,
  registration_status TEXT NOT NULL DEFAULT 'completed' CHECK (registration_status IN ('completed', 'suspended', 'revoked')),
  registered_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_employee_registrations_sp ON public.employee_registrations(sp_number);

CREATE TRIGGER trg_emp_reg_normalize_sp
  BEFORE INSERT OR UPDATE ON public.employee_registrations
  FOR EACH ROW EXECUTE FUNCTION public.normalize_sp_number();

CREATE TRIGGER trg_emp_reg_updated_at
  BEFORE UPDATE ON public.employee_registrations
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ============================================================================
-- 6. FACE_PROFILES (Strictly Private Biometric Templates)
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.face_profiles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  employee_id UUID NOT NULL UNIQUE REFERENCES public.employees(id) ON DELETE CASCADE,
  user_id UUID NOT NULL UNIQUE REFERENCES public.user_accounts(id) ON DELETE CASCADE,
  descriptor JSONB NOT NULL,
  template_version TEXT NOT NULL DEFAULT 'v1-face-grid-128',
  reference_image_path TEXT,
  consent_granted BOOLEAN NOT NULL DEFAULT TRUE,
  consent_granted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  consent_withdrawn_at TIMESTAMPTZ,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_face_profiles_employee_id ON public.face_profiles(employee_id);
CREATE INDEX IF NOT EXISTS idx_face_profiles_active ON public.face_profiles(is_active, consent_granted);

CREATE TRIGGER trg_face_profiles_updated_at
  BEFORE UPDATE ON public.face_profiles
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ============================================================================
-- 7. SHIFT_ALLOCATIONS
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.shift_allocations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  employee_id UUID NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
  shift_id UUID NOT NULL REFERENCES public.shifts(id) ON DELETE RESTRICT,
  effective_from DATE NOT NULL DEFAULT CURRENT_DATE,
  effective_to DATE,
  assigned_by UUID REFERENCES public.admin_users(id) ON DELETE SET NULL,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (effective_to IS NULL OR effective_to >= effective_from)
);

CREATE INDEX IF NOT EXISTS idx_shift_allocations_emp_dates
  ON public.shift_allocations(employee_id, effective_from DESC);

CREATE TRIGGER trg_shift_allocations_updated_at
  BEFORE UPDATE ON public.shift_allocations
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ============================================================================
-- 8. DUTY_ENTRIES
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.duty_entries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  employee_id UUID NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
  sp_number TEXT NOT NULL,
  employee_name TEXT NOT NULL,
  duty_date DATE NOT NULL,
  shift_id UUID REFERENCES public.shifts(id) ON DELETE SET NULL,
  shift_code TEXT NOT NULL DEFAULT 'G' CHECK (shift_code IN ('A', 'B', 'C', 'G')),
  is_overnight BOOLEAN NOT NULL DEFAULT FALSE,

  -- Duty IN details
  duty_in_at TIMESTAMPTZ NOT NULL,
  duty_in_method TEXT NOT NULL CHECK (duty_in_method IN ('face_recognition', 'simple_punch', 'admin_manual')),
  duty_in_status TEXT NOT NULL DEFAULT 'pending' CHECK (duty_in_status IN ('pending', 'approved', 'rejected')),
  duty_in_remarks TEXT,
  duty_in_photo_path TEXT,
  duty_in_confidence NUMERIC(5,4),

  -- Duty OUT details
  duty_out_at TIMESTAMPTZ,
  duty_out_date DATE,
  duty_out_method TEXT CHECK (duty_out_method IN ('face_recognition', 'manual_sp', 'admin_manual')),
  duty_out_status TEXT CHECK (duty_out_status IN ('pending', 'approved', 'rejected')),
  duty_out_remarks TEXT,
  duty_out_photo_path TEXT,
  duty_out_confidence NUMERIC(5,4),

  -- Overall status computed/updated on punch & approval
  overall_status TEXT NOT NULL DEFAULT 'pending' CHECK (overall_status IN ('pending', 'approved', 'rejected', 'partial')),

  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

  CHECK (duty_out_at IS NULL OR duty_out_at >= duty_in_at)
);

-- Prevent duplicate active (pending/approved) Duty IN for the same employee on the same duty date
CREATE UNIQUE INDEX IF NOT EXISTS uq_duty_entries_active_emp_date
  ON public.duty_entries(employee_id, duty_date)
  WHERE duty_in_status <> 'rejected';

CREATE INDEX IF NOT EXISTS idx_duty_entries_emp_date ON public.duty_entries(employee_id, duty_date DESC);
CREATE INDEX IF NOT EXISTS idx_duty_entries_duty_date ON public.duty_entries(duty_date DESC);
CREATE INDEX IF NOT EXISTS idx_duty_entries_in_status ON public.duty_entries(duty_in_status);
CREATE INDEX IF NOT EXISTS idx_duty_entries_out_status ON public.duty_entries(duty_out_status);
CREATE INDEX IF NOT EXISTS idx_duty_entries_sp_number ON public.duty_entries(sp_number);

CREATE TRIGGER trg_duty_entries_normalize_sp
  BEFORE INSERT OR UPDATE ON public.duty_entries
  FOR EACH ROW EXECUTE FUNCTION public.normalize_sp_number();

CREATE TRIGGER trg_duty_entries_updated_at
  BEFORE UPDATE ON public.duty_entries
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ============================================================================
-- 9. DUTY_APPROVALS (Immutable Approval Audit Trail & History)
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.duty_approvals (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  duty_entry_id UUID NOT NULL REFERENCES public.duty_entries(id) ON DELETE CASCADE,
  employee_id UUID NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
  punch_type TEXT NOT NULL CHECK (punch_type IN ('DUTY_IN', 'DUTY_OUT')),
  punch_date DATE NOT NULL,
  punch_time TIMESTAMPTZ NOT NULL,
  punch_method TEXT NOT NULL,
  previous_status TEXT NOT NULL CHECK (previous_status IN ('pending', 'approved', 'rejected')),
  new_status TEXT NOT NULL CHECK (new_status IN ('pending', 'approved', 'rejected')),
  reviewed_by UUID REFERENCES public.admin_users(id) ON DELETE SET NULL,
  reviewed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  remarks TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_duty_approvals_entry ON public.duty_approvals(duty_entry_id);
CREATE INDEX IF NOT EXISTS idx_duty_approvals_emp ON public.duty_approvals(employee_id, reviewed_at DESC);
CREATE INDEX IF NOT EXISTS idx_duty_approvals_reviewed_at ON public.duty_approvals(reviewed_at DESC);

-- ============================================================================
-- 10. OFF_DAY_RECORDS (Managed independently from Leaves & Absences)
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.off_day_records (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  employee_id UUID NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
  off_date DATE NOT NULL,
  reason TEXT DEFAULT 'Weekly OFF',
  assigned_by UUID REFERENCES public.admin_users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (employee_id, off_date)
);

CREATE INDEX IF NOT EXISTS idx_off_day_records_emp_date ON public.off_day_records(employee_id, off_date DESC);
CREATE INDEX IF NOT EXISTS idx_off_day_records_date ON public.off_day_records(off_date);

CREATE TRIGGER trg_off_day_records_updated_at
  BEFORE UPDATE ON public.off_day_records
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ============================================================================
-- 11. LEAVE_RECORDS (Managed independently from OFF Days & Absences)
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.leave_records (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  employee_id UUID NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
  leave_date DATE NOT NULL,
  leave_type TEXT NOT NULL DEFAULT 'casual' CHECK (leave_type IN ('casual', 'sick', 'earned', 'emergency', 'unpaid', 'other')),
  status TEXT NOT NULL DEFAULT 'approved' CHECK (status IN ('pending', 'approved', 'rejected')),
  reason TEXT,
  approved_by UUID REFERENCES public.admin_users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (employee_id, leave_date)
);

CREATE INDEX IF NOT EXISTS idx_leave_records_emp_date ON public.leave_records(employee_id, leave_date DESC);
CREATE INDEX IF NOT EXISTS idx_leave_records_date ON public.leave_records(leave_date);

CREATE TRIGGER trg_leave_records_updated_at
  BEFORE UPDATE ON public.leave_records
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ============================================================================
-- 12. SAFETY_PASSES (Protected Document Metadata - Private Bucket)
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.safety_passes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  employee_id UUID NOT NULL UNIQUE REFERENCES public.employees(id) ON DELETE CASCADE,
  sp_number TEXT NOT NULL UNIQUE,
  storage_path TEXT NOT NULL,
  file_name TEXT,
  mime_type TEXT,
  valid_from DATE,
  valid_until DATE,
  uploaded_by UUID REFERENCES public.admin_users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_safety_passes_emp ON public.safety_passes(employee_id);
CREATE INDEX IF NOT EXISTS idx_safety_passes_sp ON public.safety_passes(sp_number);

CREATE TRIGGER trg_safety_passes_normalize_sp
  BEFORE INSERT OR UPDATE ON public.safety_passes
  FOR EACH ROW EXECUTE FUNCTION public.normalize_sp_number();

CREATE TRIGGER trg_safety_passes_updated_at
  BEFORE UPDATE ON public.safety_passes
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ============================================================================
-- 13. AUDIT_LOGS (Complete Administrative Action Trail)
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  actor_role TEXT NOT NULL,
  actor_name TEXT,
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT,
  old_values JSONB,
  new_values JSONB,
  ip_address TEXT,
  user_agent TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_audit_logs_created_at ON public.audit_logs(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_logs_entity ON public.audit_logs(entity_type, entity_id);
CREATE INDEX IF NOT EXISTS idx_audit_logs_actor ON public.audit_logs(actor_user_id);

-- ============================================================================
-- TRANSACTION-SAFE RPCs (Server-side enforcement with row locking)
-- ============================================================================

-- Verify SP Number safely without exposing the full employees table publicly
CREATE OR REPLACE FUNCTION public.verify_employee_sp_number(p_sp_number TEXT)
RETURNS TABLE (
  employee_id UUID,
  sp_number TEXT,
  employee_name TEXT,
  designation TEXT,
  is_active BOOLEAN,
  is_registered BOOLEAN,
  assigned_shift_code TEXT
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_sp TEXT := UPPER(TRIM(COALESCE(p_sp_number, '')));
BEGIN
  IF v_sp = '' THEN
    RETURN;
  END IF;

  RETURN QUERY
  SELECT
    e.id,
    e.sp_number,
    e.employee_name,
    e.designation,
    e.is_active,
    EXISTS (
      SELECT 1 FROM public.employee_registrations er
      WHERE er.employee_id = e.id AND er.registration_status = 'completed'
    ) AS is_registered,
    COALESCE(
      (
        SELECT s.code
        FROM public.shift_allocations sa
        JOIN public.shifts s ON s.id = sa.shift_id
        WHERE sa.employee_id = e.id
          AND sa.effective_from <= CURRENT_DATE
          AND (sa.effective_to IS NULL OR sa.effective_to >= CURRENT_DATE)
        ORDER BY sa.effective_from DESC
        LIMIT 1
      ),
      (SELECT s2.code FROM public.shifts s2 WHERE s2.id = e.default_shift_id),
      'G'
    ) AS assigned_shift_code
  FROM public.employees e
  WHERE e.sp_number = v_sp
  LIMIT 1;
END;
$$;

-- Atomic Approval RPC with SELECT ... FOR UPDATE to prevent conflicting approvals
CREATE OR REPLACE FUNCTION public.process_duty_approval(
  p_duty_entry_id UUID,
  p_punch_type TEXT,
  p_decision TEXT,
  p_remarks TEXT,
  p_admin_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_entry public.duty_entries%ROWTYPE;
  v_prev_status TEXT;
  v_punch_date DATE;
  v_punch_time TIMESTAMPTZ;
  v_punch_method TEXT;
  v_new_in_status TEXT;
  v_new_out_status TEXT;
  v_overall TEXT;
BEGIN
  IF p_punch_type NOT IN ('DUTY_IN', 'DUTY_OUT') THEN
    RAISE EXCEPTION 'Invalid punch_type: %', p_punch_type;
  END IF;

  IF p_decision NOT IN ('approved', 'rejected') THEN
    RAISE EXCEPTION 'Invalid decision: %', p_decision;
  END IF;

  IF p_decision = 'rejected' AND LENGTH(TRIM(COALESCE(p_remarks, ''))) = 0 THEN
    RAISE EXCEPTION 'Rejection remarks are mandatory when rejecting a punch.';
  END IF;

  -- Lock the row so two admins cannot concurrently approve/reject the same punch
  SELECT * INTO v_entry
  FROM public.duty_entries
  WHERE id = p_duty_entry_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Duty entry not found.';
  END IF;

  IF p_punch_type = 'DUTY_IN' THEN
    v_prev_status := v_entry.duty_in_status;
    IF v_prev_status <> 'pending' THEN
      RAISE EXCEPTION 'Duty IN punch has already been processed (current status: %).', v_prev_status;
    END IF;
    v_punch_date := v_entry.duty_date;
    v_punch_time := v_entry.duty_in_at;
    v_punch_method := v_entry.duty_in_method;
    v_new_in_status := p_decision;
    v_new_out_status := v_entry.duty_out_status;
  ELSE
    IF v_entry.duty_out_at IS NULL THEN
      RAISE EXCEPTION 'No Duty OUT punch exists for this entry.';
    END IF;
    v_prev_status := COALESCE(v_entry.duty_out_status, 'pending');
    IF v_prev_status <> 'pending' THEN
      RAISE EXCEPTION 'Duty OUT punch has already been processed (current status: %).', v_prev_status;
    END IF;
    v_punch_date := COALESCE(v_entry.duty_out_date, v_entry.duty_date);
    v_punch_time := v_entry.duty_out_at;
    v_punch_method := COALESCE(v_entry.duty_out_method, 'manual_sp');
    v_new_in_status := v_entry.duty_in_status;
    v_new_out_status := p_decision;
  END IF;

  -- Compute overall status
  IF v_new_in_status = 'rejected' THEN
    v_overall := 'rejected';
  ELSIF v_new_in_status = 'approved' AND (v_new_out_status IS NULL OR v_new_out_status = 'pending') THEN
    v_overall := CASE WHEN v_entry.duty_out_at IS NULL THEN 'partial' ELSE 'pending' END;
  ELSIF v_new_in_status = 'approved' AND v_new_out_status = 'approved' THEN
    v_overall := 'approved';
  ELSIF v_new_in_status = 'approved' AND v_new_out_status = 'rejected' THEN
    v_overall := 'partial';
  ELSE
    v_overall := 'pending';
  END IF;

  UPDATE public.duty_entries
  SET
    duty_in_status = v_new_in_status,
    duty_in_remarks = CASE WHEN p_punch_type = 'DUTY_IN' THEN p_remarks ELSE duty_in_remarks END,
    duty_out_status = v_new_out_status,
    duty_out_remarks = CASE WHEN p_punch_type = 'DUTY_OUT' THEN p_remarks ELSE duty_out_remarks END,
    overall_status = v_overall,
    updated_at = NOW()
  WHERE id = p_duty_entry_id;

  INSERT INTO public.duty_approvals (
    duty_entry_id,
    employee_id,
    punch_type,
    punch_date,
    punch_time,
    punch_method,
    previous_status,
    new_status,
    reviewed_by,
    reviewed_at,
    remarks
  ) VALUES (
    p_duty_entry_id,
    v_entry.employee_id,
    p_punch_type,
    v_punch_date,
    v_punch_time,
    v_punch_method,
    v_prev_status,
    p_decision,
    p_admin_id,
    NOW(),
    p_remarks
  );

  RETURN jsonb_build_object(
    'duty_entry_id', p_duty_entry_id,
    'punch_type', p_punch_type,
    'previous_status', v_prev_status,
    'new_status', p_decision,
    'overall_status', v_overall
  );
END;
$$;

-- ============================================================================
-- ROW LEVEL SECURITY (RLS) POLICIES
-- ============================================================================

ALTER TABLE public.shifts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.employees ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admin_users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.employee_registrations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.face_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.shift_allocations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.duty_entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.duty_approvals ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.off_day_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.leave_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.safety_passes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;

-- SHIFTS: readable by authenticated users, writable by admins
CREATE POLICY "shifts_select_authenticated" ON public.shifts
  FOR SELECT TO authenticated USING (TRUE);
CREATE POLICY "shifts_admin_all" ON public.shifts
  FOR ALL TO authenticated USING (public.is_active_admin()) WITH CHECK (public.is_active_admin());

-- EMPLOYEES: employees can only view their own record; admins have full access
CREATE POLICY "employees_select_own" ON public.employees
  FOR SELECT TO authenticated USING (id = public.current_employee_id() OR public.is_active_admin());
CREATE POLICY "employees_admin_all" ON public.employees
  FOR ALL TO authenticated USING (public.is_active_admin()) WITH CHECK (public.is_active_admin());

-- ADMIN_USERS: admins can view own record; super_admins manage all
CREATE POLICY "admin_users_select_self_or_admin" ON public.admin_users
  FOR SELECT TO authenticated USING (user_id = auth.uid() OR public.is_active_admin());
CREATE POLICY "admin_users_manage_super" ON public.admin_users
  FOR ALL TO authenticated USING (
    EXISTS (SELECT 1 FROM public.admin_users WHERE user_id = auth.uid() AND admin_role = 'super_admin' AND is_active = TRUE)
  );

-- USER_ACCOUNTS: users see/update only their own non-sensitive profile; admins full access
CREATE POLICY "user_accounts_select_own" ON public.user_accounts
  FOR SELECT TO authenticated USING (id = auth.uid() OR public.is_active_admin());
CREATE POLICY "user_accounts_update_own" ON public.user_accounts
  FOR UPDATE TO authenticated USING (id = auth.uid()) WITH CHECK (id = auth.uid());
CREATE POLICY "user_accounts_admin_all" ON public.user_accounts
  FOR ALL TO authenticated USING (public.is_active_admin()) WITH CHECK (public.is_active_admin());

-- EMPLOYEE_REGISTRATIONS: own read, admin full
CREATE POLICY "emp_reg_select_own" ON public.employee_registrations
  FOR SELECT TO authenticated USING (user_id = auth.uid() OR public.is_active_admin());
CREATE POLICY "emp_reg_admin_all" ON public.employee_registrations
  FOR ALL TO authenticated USING (public.is_active_admin()) WITH CHECK (public.is_active_admin());

-- FACE_PROFILES: strictly owner + active admin ONLY (never public!)
CREATE POLICY "face_profiles_select_own" ON public.face_profiles
  FOR SELECT TO authenticated USING (user_id = auth.uid() OR public.is_active_admin());
CREATE POLICY "face_profiles_update_own" ON public.face_profiles
  FOR UPDATE TO authenticated USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());
CREATE POLICY "face_profiles_admin_all" ON public.face_profiles
  FOR ALL TO authenticated USING (public.is_active_admin()) WITH CHECK (public.is_active_admin());

-- SHIFT_ALLOCATIONS: own read, admin full
CREATE POLICY "shift_alloc_select_own" ON public.shift_allocations
  FOR SELECT TO authenticated USING (employee_id = public.current_employee_id() OR public.is_active_admin());
CREATE POLICY "shift_alloc_admin_all" ON public.shift_allocations
  FOR ALL TO authenticated USING (public.is_active_admin()) WITH CHECK (public.is_active_admin());

-- DUTY_ENTRIES: employees see ONLY their own entries; admins full access
CREATE POLICY "duty_entries_select_own" ON public.duty_entries
  FOR SELECT TO authenticated USING (employee_id = public.current_employee_id() OR public.is_active_admin());
CREATE POLICY "duty_entries_admin_all" ON public.duty_entries
  FOR ALL TO authenticated USING (public.is_active_admin()) WITH CHECK (public.is_active_admin());

-- DUTY_APPROVALS: employees see approvals for their own punches; admins full access
CREATE POLICY "duty_approvals_select_own" ON public.duty_approvals
  FOR SELECT TO authenticated USING (employee_id = public.current_employee_id() OR public.is_active_admin());
CREATE POLICY "duty_approvals_admin_all" ON public.duty_approvals
  FOR ALL TO authenticated USING (public.is_active_admin()) WITH CHECK (public.is_active_admin());

-- OFF_DAY_RECORDS: own read, admin full
CREATE POLICY "off_days_select_own" ON public.off_day_records
  FOR SELECT TO authenticated USING (employee_id = public.current_employee_id() OR public.is_active_admin());
CREATE POLICY "off_days_admin_all" ON public.off_day_records
  FOR ALL TO authenticated USING (public.is_active_admin()) WITH CHECK (public.is_active_admin());

-- LEAVE_RECORDS: own read, admin full
CREATE POLICY "leaves_select_own" ON public.leave_records
  FOR SELECT TO authenticated USING (employee_id = public.current_employee_id() OR public.is_active_admin());
CREATE POLICY "leaves_admin_all" ON public.leave_records
  FOR ALL TO authenticated USING (public.is_active_admin()) WITH CHECK (public.is_active_admin());

-- SAFETY_PASSES: strictly own read + admin full
CREATE POLICY "safety_passes_select_own" ON public.safety_passes
  FOR SELECT TO authenticated USING (employee_id = public.current_employee_id() OR public.is_active_admin());
CREATE POLICY "safety_passes_admin_all" ON public.safety_passes
  FOR ALL TO authenticated USING (public.is_active_admin()) WITH CHECK (public.is_active_admin());

-- AUDIT_LOGS: strictly active admins only (read-only via normal auth; inserted by server)
CREATE POLICY "audit_logs_admin_select" ON public.audit_logs
  FOR SELECT TO authenticated USING (public.is_active_admin());

-- ============================================================================
-- STORAGE BUCKETS (Private buckets with strict access control)
-- ============================================================================

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES
  ('profile-pictures',  'profile-pictures',  FALSE, 5242880, ARRAY['image/jpeg', 'image/png', 'image/webp']),
  ('safety-passes',     'safety-passes',     FALSE, 10485760, ARRAY['image/jpeg', 'image/png', 'image/webp', 'application/pdf']),
  ('biometric-private', 'biometric-private', FALSE, 5242880, ARRAY['image/jpeg', 'image/png', 'image/webp']),
  ('punch-photos',      'punch-photos',      FALSE, 5242880, ARRAY['image/jpeg', 'image/png', 'image/webp'])
ON CONFLICT (id) DO NOTHING;

-- Storage RLS: users can only read/write inside their own folder (<auth.uid()>/...), admins can access all
CREATE POLICY "storage_profile_own_or_admin" ON storage.objects
  FOR ALL TO authenticated
  USING (
    bucket_id = 'profile-pictures'
    AND ((storage.foldername(name))[1] = auth.uid()::text OR public.is_active_admin())
  )
  WITH CHECK (
    bucket_id = 'profile-pictures'
    AND ((storage.foldername(name))[1] = auth.uid()::text OR public.is_active_admin())
  );

CREATE POLICY "storage_safety_pass_own_or_admin" ON storage.objects
  FOR SELECT TO authenticated
  USING (
    bucket_id = 'safety-passes'
    AND ((storage.foldername(name))[1] = public.current_employee_id()::text OR public.is_active_admin())
  );

CREATE POLICY "storage_safety_pass_admin_write" ON storage.objects
  FOR ALL TO authenticated
  USING (bucket_id = 'safety-passes' AND public.is_active_admin())
  WITH CHECK (bucket_id = 'safety-passes' AND public.is_active_admin());

-- Lock down SECURITY DEFINER RPC execution strictly to server-side service_role
REVOKE ALL ON FUNCTION public.verify_employee_sp_number(TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.verify_employee_sp_number(TEXT) TO service_role;

REVOKE ALL ON FUNCTION public.process_duty_approval(UUID, TEXT, TEXT, TEXT, UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.process_duty_approval(UUID, TEXT, TEXT, TEXT, UUID) TO service_role;

CREATE POLICY "storage_biometric_own_or_admin" ON storage.objects
  FOR ALL TO authenticated
  USING (
    bucket_id = 'biometric-private'
    AND ((storage.foldername(name))[1] = auth.uid()::text OR public.is_active_admin())
  )
  WITH CHECK (
    bucket_id = 'biometric-private'
    AND ((storage.foldername(name))[1] = auth.uid()::text OR public.is_active_admin())
  );

CREATE POLICY "storage_punch_photos_admin_read" ON storage.objects
  FOR SELECT TO authenticated
  USING (bucket_id = 'punch-photos' AND public.is_active_admin());
