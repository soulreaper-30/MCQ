# Hindustan MCQ Assessment Portal

A focused, production-ready Online Examination Portal replicating the **5-screen workflow and editorial visual design** of the Hindustan University Machine Learning Foundations Assessment (`ML101`), secured with **Supabase PostgreSQL, Row Level Security, Supabase Auth, and Edge Functions**.

---

## Five-Screen Application Structure

1. **Student Landing Page** (`/`) — [StartWindow.tsx](src/pages/StartWindow.tsx)
   - Warm ivory (`#F3ECE9`) editorial canvas, crisp elevated card (`#FAF7F5`) with coral-orange radial glow (`#EC6745`), deep teal typography & lockdown banner (`#234E4B`).
   - Displays **Machine Learning Foundations Assessment** metrics (`10 Questions`, `60 Seconds Per Question`, `10 Minutes Total Duration`).
   - Validates Full Name & University Email against `student_roster` and `exam_attempts` via the `student-verify` Edge Function (rejects unregistered, blocked, already completed, or auto-locked students).
2. **Active Examination Interface** (`/exam/:id`) — [ActiveTestWindow.tsx](src/pages/ActiveTestWindow.tsx) & [QuestionPreviewModal.tsx](src/components/exam/QuestionPreviewModal.tsx)
   - Displays verified student email, server-anchored 10-minute global countdown timer, and independent 60-second per-question progress bar (auto-advances and locks expired questions as read-only).
   - Question Preview Grid modal with Answered, Unanswered, Expired, and Current states.
   - Browser-level lockdown monitoring: fullscreen enforcement, tab/visibility switch, window blur, fullscreen exit, split-screen resize, back-navigation prevention, clipboard/context-menu/text-selection/restricted-shortcut blocking, and reload/interruption detection.
3. **Student Result Screen** (`/result/:id`) — [ResultScreen.tsx](src/pages/ResultScreen.tsx)
   - Centered dark-teal scorecard showing verified email, roll number, `Completed` / `Session Locked: Violation Detected` status, Final Score, Percentage, Attempted vs. Unanswered, Time Taken, and `.xlsx` export.
4. **Administrator Login** (`/admin/login`) — [AdminLogin.tsx](src/pages/AdminLogin.tsx)
   - Minimal editorial login card using **Supabase Auth** + `admin_roles` verification (no hardcoded passwords in frontend code).
5. **Administrator Dashboard** (`/admin/dashboard`) — [AdminDashboard.tsx](src/pages/AdminDashboard.tsx)
   - Top header with `Download Master Excel (.xlsx)`, `Sync`, and `Logout`.
   - 3 deep-teal KPI cards: **Total Logins** (`Allowed` / `Blocked`), **Submitted** (`% Completed`), and **Pending / Locked**.
   - 2 tabs: **Student Results** (search by roll number/name/email + status filter pills + 8-column results table) and **Manage Logins** (bulk-paste roll numbers/emails with line/comma separation, `Add / Merge Emails`, `Replace Roster`, configurable capacity default `92`, `Allowed`/`Blocked` toggle, `Reset Attempt`).

---

## Local Development & Supabase Setup

### 1. Install Dependencies & Configure `.env`
```bash
npm install
cp .env.example .env
```
Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` in `.env`.

### 2. Run Database Migrations (in order)
1. `supabase/migrations/202612090001_initial_schema.sql`
2. `supabase/migrations/202612090002_rls_and_functions.sql`
3. `supabase/migrations/202612090003_demo_seed.sql`
4. `supabase/migrations/202612090004_admin_rpcs.sql`
5. `supabase/migrations/202612090005_ml_foundations_seed.sql`

### 3. Grant Administrator Role
Create an admin user in **Supabase Auth -> Users**, then run:
```sql
INSERT INTO public.admin_roles (user_id, role, is_active)
VALUES ('<ADMIN-AUTH-USER-UUID>', 'super_admin', true);
```

### 4. Deploy Edge Functions
```bash
supabase secrets set EXAM_SESSION_SECRET="replace-with-long-random-secret"
supabase functions deploy student-verify --no-verify-jwt
supabase functions deploy student-start-exam --no-verify-jwt
supabase functions deploy student-save-answer --no-verify-jwt
supabase functions deploy student-log-violation --no-verify-jwt
supabase functions deploy student-submit-exam --no-verify-jwt
supabase functions deploy student-get-result --no-verify-jwt
```

### 5. Commands
```bash
npm run dev      # Local dev server
npm run lint     # TypeScript typecheck (tsc --noEmit)
npm test         # Vitest unit & component suite
npm run build    # Production bundle (tsc -b && vite build)
```
