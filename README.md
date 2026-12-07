# Duty Management System (DMS)

Production-ready workforce **Duty Management System** built with **Next.js (App Router + TypeScript)**, **Tailwind CSS**, **Supabase (PostgreSQL, Auth, Storage, RLS, Atomic RPCs)**, **Vercel**, and **Capacitor Android APK** built via **GitHub Actions**.

---

## Key Features

- **Official Employee Master Database**: Imported directly from `data/EMP master list.xlsx` (**246 verified employee records**), with automatic uppercase SP Number normalization, duplicate prevention, and real-time green-tick / red-cross verification.
- **Duty Entry Module (`/duty-entry`)**:
  - **Duty IN**: Face Recognition Punch & Simple Punch.
  - **Duty OUT**: Face Recognition Punch & Manual SP Number Entry (uppercase auto-convert, live master lookup, confirmation dialog).
  - Strict sequence enforcement: prevents duplicate Duty IN, duplicate Duty OUT, Duty OUT without active Duty IN, and automatically links overnight **C Shift** Duty OUT to the preceding shift date.
  - Every new punch starts as **Pending Approval**.
- **Employee Registration & Portal (`/employee/register`, `/employee/login`, `/employee/dashboard`)**:
  - Mandatory official SP Number verification, device camera face enrollment with explicit biometric consent (withdrawable anytime), mobile validation, and strong password hashing via Supabase Auth.
  - Personal dashboard with Year/Month filters, 7 KPI summary cards (Total Duty, A/B/C/G Shift Duty, OFF Days, Leave Days), full monthly calendar table, separate Pending Approval view, editable profile picture, immutable Name & SP Number, and full-screen zoomable **Safety Pass** preview.
- **Admin Control Console (`/admin/login`, `/admin/dashboard`, `/admin/approvals`, `/admin/employees`, `/admin/shifts`, `/admin/off-leaves`, `/admin/audit-logs`)**:
  - Separate role-verified Admin login (zero public default password).
  - 9 live KPIs + interactive Recharts analytics.
  - Transaction-safe (`SELECT ... FOR UPDATE`) single & bulk punch approval/rejection with mandatory rejection remarks and immutable approval history.
  - Complete management for all 246 master employees (edit profile, upload Safety Pass / photo, assign shifts, activate/deactivate, secure password reset, duty timing corrections).
  - Dedicated A/B/C/G shift management, OFF Day & Leave management, and full audit log viewer.

---

## Quick Setup & Deployment

### 1. Environment Variables

Copy `.env.example` to `.env.local` and configure:

```env
NEXT_PUBLIC_SUPABASE_URL=https://<your-project>.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=<your-anon-key>
SUPABASE_SERVICE_ROLE_KEY=<your-service-role-key>
NEXT_PUBLIC_APP_URL=https://<your-app>.vercel.app
```

> **Security**: Never expose `SUPABASE_SERVICE_ROLE_KEY` in frontend code or prefix it with `NEXT_PUBLIC_`.

### 2. Database Migrations & Employee Master Import

Apply the migrations in `supabase/migrations/` (via Supabase SQL Editor or Supabase CLI):
1. `supabase/migrations/0001_initial_schema.sql` — All 13 normalized tables, indexes, triggers, default shifts (A/B/C/G), RLS policies, private storage buckets, and atomic RPCs.
2. `supabase/migrations/0002_seed_employees_master.sql` — All 246 verified employee records from `EMP master list.xlsx`.

Or run the live Excel importer directly:
```bash
npm run import:employees
```

### 3. Initial Super Admin Setup (Secure Bootstrap)

No default admin password is hardcoded anywhere. Provision your first Super Admin securely using environment variables:

```bash
INITIAL_ADMIN_EMAIL="admin@yourdomain.com" \
INITIAL_ADMIN_PASSWORD="YourStrongPassword123!" \
INITIAL_ADMIN_NAME="Operations Admin" \
npm run bootstrap:admin
```

### 4. Database Backup & Export

Export a complete timestamped JSON snapshot of all database tables into `backups/`:

```bash
npm run backup:db
```

### 5. Android APK Cloud Build (No Android Studio Needed)

The GitHub Actions workflow `.github/workflows/build-android-apk.yml` builds an installable Android APK on every push to `main` (or manual dispatch):

1. Configure GitHub Repository Secrets:
   - `PRODUCTION_APP_URL`: Your live HTTPS Vercel URL
   - Optional Release Signing Secrets (for signed Play/Release APK):
     - `ANDROID_KEYSTORE_BASE64`
     - `ANDROID_KEYSTORE_PASSWORD`
     - `ANDROID_KEY_ALIAS`
     - `ANDROID_KEY_PASSWORD`
2. Trigger **Actions -> Build Android APK** or push to `main`.
3. Download the APK from the workflow **Artifacts** or the repository **Releases** page.

### 6. Installing the APK on Android

1. Download `DutyManagementSystem-release.apk` (or `DutyManagementSystem-debug.apk`) on your Android phone.
2. Open the downloaded `.apk` file and allow **"Install from this source"** if prompted.
3. Launch **Duty Management System** and grant **Camera** permission when using Face Registration or Face Recognition Punch.
