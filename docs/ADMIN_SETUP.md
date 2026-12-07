# Administrator Setup & Operations Guide

## 1. Initial Super Admin Bootstrap (Zero Hardcoded Passwords)

This system never ships with a public default admin password. To provision the first Super Admin after applying the Supabase database migrations:

1. Ensure `.env.local` (or shell environment) contains:
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `SUPABASE_SERVICE_ROLE_KEY`
2. Run the bootstrap script with your chosen strong credentials:

```powershell
$env:INITIAL_ADMIN_EMAIL = "admin@yourcompany.com"
$env:INITIAL_ADMIN_PASSWORD = "ChangeMe!Strong2026"
$env:INITIAL_ADMIN_NAME = "Operations Administrator"
npm run bootstrap:admin
```

3. Sign in at `/admin/login` using the email and password you configured.

## 2. Importing / Re-Syncing the Official Employee Master List

The official Excel sheet (`EMP master list.xlsx`, 246 employees) is located at `data/EMP master list.xlsx` and also encoded in `supabase/migrations/0002_seed_employees_master.sql`.

To re-import or update records from an updated Excel file:
```powershell
npm run import:employees
```
- Converts all `SAFETYPASSNO` values to uppercase automatically.
- Prevents duplicate SP Numbers via `UNIQUE (sp_number)` and `ON CONFLICT (sp_number) DO UPDATE`.
- Preserves official employee names and designations.

## 3. Database Backup & Export

To export all operational tables to a timestamped JSON archive under `backups/`:
```powershell
npm run backup:db
```
For full PostgreSQL dumps, use Supabase Dashboard -> Database -> Backups or `pg_dump` with your direct Postgres connection string.
