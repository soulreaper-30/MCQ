# FormGuard — Secure Online MCQ Examination Platform

FormGuard is a production-ready, mobile-first online MCQ examination platform combining a Google Forms-inspired candidate experience with administrator-controlled waiting room admission, server-enforced timers, real-time security monitoring, automated & professor-adjustable scoring, and six-sheet Excel reporting.

---

## Architecture Overview

- **Frontend:** React 19, TypeScript, Vite, Tailwind CSS, Framer Motion, Lucide React, React Hook Form, Zod, date-fns, Recharts, SheetJS (`xlsx`).
- **Backend:** Supabase (PostgreSQL with 14 normalized tables, Row Level Security, Supabase Auth, Supabase Realtime, Storage, and 8 Deno Edge Functions).
- **Hosting:** Vercel (SPA routing + security headers via `vercel.json`) + Supabase Cloud.

### Application Routes

- `/` — Student Exam Link Entry & Platform Overview ([LandingPage.tsx](src/pages/LandingPage.tsx))
- `/exam/:examId` — Student Examination Portal ([StudentPortal.tsx](src/pages/StudentPortal.tsx))
  - Verification → Live Waiting Room → Examination Instructions → Google Forms-style Assessment → Completion / Termination Screen
- `/admin/login` — Administrator Authentication & Password Reset ([AdminLogin.tsx](src/pages/AdminLogin.tsx))
- `/admin` — Protected Administrator Portal with 10 modules ([AdminDashboard.tsx](src/pages/AdminDashboard.tsx)):
  1. Dashboard (9 live KPIs, 4 Recharts charts, 6 quick actions)
  2. Examination Management
  3. Question Bank (Manual CRUD, Sections, Image Upload, Excel Import with row validation)
  4. Student Management (Eligibility resets preserving audit logs)
  5. Admission Control (Individual, Reject, Admit All, Revoke Unused, Close Admission, Realtime queue)
  6. Live Examination Monitoring (Live student progress & individual inspector)
  7. Security Activity & Admin Audit Logs
  8. Results & Evaluation (Automated scoring, Professor Mark Adjustments, Analytics)
  9. Excel Export Centre (6-sheet XLSX workbook + per-sheet exports)
  10. Application Settings & Documented Browser Limitations

---

## Setup & Deployment

### 1. Local Installation

```bash
npm install
cp .env.example .env
```

Set the following public keys in `.env` (never place `SUPABASE_SERVICE_ROLE_KEY` in frontend `.env`):

```env
VITE_SUPABASE_URL=https://your-project-ref.supabase.co
VITE_SUPABASE_ANON_KEY=your-supabase-anon-key
VITE_APP_NAME=FormGuard
```

### 2. Supabase Database Migrations

Run the SQL migrations in order via the Supabase SQL Editor or Supabase CLI (`supabase db push`):

1. `supabase/migrations/202612140001_initial_schema.sql` — 14 tables, indexes, constraints, triggers
2. `supabase/migrations/202612140002_rls_and_rpcs.sql` — RLS policies, storage bucket, privileged admin RPCs, Realtime publication

### 3. Create First Administrator Account

1. Create a user in **Supabase Dashboard → Authentication → Users** (e.g., `admin@institution.edu`).
2. Insert the administrator profile in SQL Editor using that user's UUID:

```sql
INSERT INTO public.profiles (id, email, full_name, role, is_active)
VALUES ('<AUTH-USER-UUID>', 'admin@institution.edu', 'Chief Examination Officer', 'super_admin', true);
```

### 4. Deploy Supabase Edge Functions

```bash
supabase secrets set EXAM_SESSION_SECRET="replace-with-64-char-random-secret"
supabase functions deploy student-exam-info --no-verify-jwt
supabase functions deploy student-verify --no-verify-jwt
supabase functions deploy student-waiting-status --no-verify-jwt
supabase functions deploy student-start-exam --no-verify-jwt
supabase functions deploy student-save-answer --no-verify-jwt
supabase functions deploy student-security-event --no-verify-jwt
supabase functions deploy student-submit-exam --no-verify-jwt
supabase functions deploy student-get-result --no-verify-jwt
```

### 5. Deploy Frontend to Vercel

1. Push the repository to GitHub.
2. Import the repository in **Vercel**.
3. Configure Environment Variables in Vercel:
   - `VITE_SUPABASE_URL`
   - `VITE_SUPABASE_ANON_KEY`
4. Deploy (`vercel.json` handles SPA rewrites for `/admin` and `/exam/:examId` plus security headers).

---

## Verification Commands

```bash
npm run typecheck   # TypeScript strict check
npm run lint        # ESLint check
npm test            # Vitest unit & integration suite
npm run build       # Production Vite bundle
```

See [docs/DEPLOYMENT_AND_TESTING.md](docs/DEPLOYMENT_AND_TESTING.md) for the full production testing checklist, 70-concurrent-student load test guidance, and documented mobile browser security boundaries.
