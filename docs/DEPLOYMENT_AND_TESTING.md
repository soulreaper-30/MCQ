# FormGuard — Production Testing & Browser Security Boundaries

## 1. Documented Browser Security Limitations (Transparent Policy)

FormGuard runs in standard web browsers (Google Chrome on Android, Safari on iOS, and desktop browsers) without requiring students to install native proctoring apps.

### Reliably Enforced & Logged Events
- **Tab Switching / Page Hidden (`visibilitychange` hidden & `pagehide`):** The first detected hidden-page event during an active attempt immediately triggers idempotent termination, preserves saved answers, locks the attempt, and records a zero score (when configured).
- **Copy (`copy`) & Cut (`cut`):** Default clipboard actions are prevented where supported and trigger immediate termination.
- **Paste (`paste`):** Logged with question/field metadata and enforced per examination policy (`log_only`, `block_and_log`, or `terminate`).
- **Restricted Keyboard Shortcuts:** Best-effort prevention for `Ctrl+C`, `Ctrl+X`, `Ctrl+U`, `Ctrl+S`, `Ctrl+P`, `Ctrl+F`, `Cmd+C`, `Cmd+F`. (Browser/OS-level shortcuts cannot be overridden by any web page.)
- **Fullscreen Exit (`fullscreenchange`):** Logged and enforced per `fullscreen_policy` (`log_only`, `warn`, `terminate`). Note: iPhone Safari does not support the standard DOM Fullscreen API on non-video elements, so FormGuard falls back gracefully without crashing.
- **Window Blur:** Simple `window.blur` events are **not** treated as proof of tab switching because browser address-bar clicks, autofill popups, or system notifications can trigger `blur` legitimately.

### Activities That Cannot Be Reliably Detected by Any Standard Web Application
- Browser menu **Find in Page** (e.g., Chrome "Find in page").
- Third-party **AI browser side panels** (e.g., Monica) or browser extensions reading page DOM.
- OS-level **screenshots**, screen recording, or OCR performed on screenshots.
- A **second physical device** or another person present off-screen.
- **Offline termination latency:** If a device loses connectivity before or during a violation, FormGuard immediately locks the UI locally and queues the security evidence in `localStorage`, reconciling with the backend upon reconnection. Guaranteed instantaneous server termination while offline is not claimed.

---

## 2. Functional & Security Verification Checklist

### Functional Flow
- [ ] Admin logs in at `/admin/login` using Supabase Auth + verified `profiles` row.
- [ ] Admin creates an examination, adds sections/questions manually, and imports via Excel template.
- [ ] Admin publishes exam and copies `/exam/:share_code` URL.
- [ ] Student opens URL, completes verification, and lands in Waiting Room (`WAITING`).
- [ ] Admin clicks **Admit** (or **Admit All**); student Waiting Room updates in real time (`APPROVED`).
- [ ] Student clicks **Start Examination**; single-use `admission_authorizations` row is marked `CONSUMED`.
- [ ] Student answers MCQs; server confirms `"Answer saved"`; refreshing page restores remaining time and answers without creating a duplicate attempt.
- [ ] Normal submit and timer-expiry auto-submit compute server-side scores in `examination_results`.
- [ ] Admin adjusts marks and downloads the 6-sheet Excel report (`FormGuard_Examination_Report_[Exam]_[Date].xlsx`).

### Security & Edge Cases
- [ ] Unauthenticated visit to `/admin` redirects to `/admin/login`.
- [ ] Direct PostgREST query using `anon` key cannot read `question_options.is_correct`, `students`, or `examination_results`.
- [ ] Student in `WAITING` status calling `student-start-exam` receives `403 ADMISSION_NOT_APPROVED`.
- [ ] Reusing a consumed or expired admission authorization returns `403` / `409`.
- [ ] First `visibilitychange` (`hidden`), `copy`, or `cut` event terminates attempt; refreshing `/exam/:examId` keeps the attempt locked (`TERMINATED`).
- [ ] Admin resetting eligibility archives the old attempt (`is_reset_archived = true`) while preserving all original `security_events` and `admin_audit_logs`.

---

## 3. Mobile & 70-Student Concurrency Readiness

### Mobile Browser Testing Matrix
- **Android Chrome (360px+):** Verify no horizontal overflow, `44px+` touch targets, long-press selection disabled (`fg-exam-protected`), tab switch termination, and offline queue sync when toggling Airplane Mode.
- **iPhone Safari (320px–430px):** Verify safe-area bottom/top padding (`viewport-fit=cover`), non-crashing optional fullscreen fallback, app-switch `visibilitychange` termination, and orientation changes.

### 70+ Simultaneous Student Load Profile
- **Database Indexes:** Unique/composite indexes are defined on `(examination_id, registration_number)`, `(examination_id, admission_status)`, `(attempt_id, question_id)`, and `(examination_id, server_timestamp DESC)`.
- **Admission Control:** `admin_admit_all_waiting` executes atomically inside PostgreSQL `SECURITY DEFINER` transaction and broadcasts a single exam-wide Realtime signal (`waiting:exam:{examId}`).
- **Answer Autosave:** Each answer click executes a lightweight single-row upsert on `student_responses(attempt_id, question_id)` with client-side pending queue fallback.
- **Excel Report Generation:** Client-side SheetJS workbook generation for 72 students completes in under 1 second in tests (`src/test/excel.test.ts`).
