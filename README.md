# LifeOS — Phase 1

A private personal operating system: life areas, a goal hierarchy, habits, a 5-minute daily check-in, and a journal. Built with Next.js 16 + TypeScript + Tailwind CSS 4 + Supabase (Postgres, Auth, row-level security). Arabic (RTL) is the default language, English is available, the default timezone is `Europe/Berlin`, and the default theme is dark navy.

---

## End-to-end tests (Playwright)

The app is covered by browser tests written with [Playwright](https://playwright.dev). They run against the built-in **demo mode**, so no Supabase project is needed.

```bash
npm install
npx playwright install chromium
npm run test:e2e          # run all tests (starts the dev server on port 3100 by itself)
npx playwright test --ui  # watch the browser step by step
```

What is tested (`tests/demo-mode.spec.ts`):

- without Supabase keys the app redirects to the setup page
- the demo button opens the onboarding wizard
- a new user can complete all 7 onboarding steps and lands on the daily check-in
- after onboarding, a page reload does not restart the wizard (data is persisted)
- the "Previous" button is disabled on the first onboarding step

---

## 1. Setup (about 15 minutes)

1. **Create a Supabase project** at supabase.com (free tier is fine). Pick an EU region.
2. **Run the migrations.** In the Supabase dashboard open *SQL Editor* and run these files **in order**, each one completely:
   1. `supabase/migrations/20261208000001_core.sql`
   2. `supabase/migrations/20261208000002_phase2_3_schema.sql`
   3. `supabase/migrations/20261208000003_onboarding.sql`
   4. `supabase/migrations/20261208000004_data_controls.sql`

   Alternatively, use the Supabase CLI: `npx supabase link --project-ref <ref>` then `npx supabase db push`.
3. **Auth settings** (*Authentication → URL Configuration*):
   - Site URL: `http://localhost:3000` for now (your real domain later).
   - Redirect URLs: add `http://localhost:3000/auth/callback` (and later `https://<your-domain>/auth/callback`).
   - *Email* provider: leave "Confirm email" on.
4. **Environment variables.** Copy `.env.example` to `.env.local` and fill in values from *Project Settings → API Keys*:
   ```
   NEXT_PUBLIC_SUPABASE_URL=https://<ref>.supabase.co
   NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=sb_publishable_...   # or the legacy anon key
   SUPABASE_SECRET_KEY=sb_secret_...                         # optional, server-only: enables "Delete my account"
   ```
   Never put the secret key in a `NEXT_PUBLIC_` variable.
5. **Run it.** `npm install` then `npm run dev`, open http://localhost:3000, create an account, confirm the email, and go through onboarding.

**Deploying (e.g. Vercel):** import the folder, set the same environment variables, then add the production URL to Supabase's Site URL and Redirect URLs. Once deployed over HTTPS, the app can be installed as a PWA ("Add to Home Screen" / "Install app").

**Backups:** Supabase's free tier has no point-in-time recovery. Use *Settings → Export everything (JSON)* regularly (for example, weekly) and keep the files somewhere safe. On a paid plan, also enable Supabase's daily backups.

---

## 2. Architecture

```
src/
  proxy.ts                  Next 16 "proxy" (formerly middleware): refreshes the auth cookie, redirects signed-out users
  app/
    (auth)/login|signup|forgot-password     public auth pages
    auth/callback|confirm|reset-password    email-link handlers (PKCE / token_hash) + new-password form
    onboarding/                              first-run wizard → one atomic RPC
    (app)/                                   signed-in area; layout loads profile, gates onboarding
      page.tsx (Overview) checkin/ goals/ goals/[id]/ areas/ habits/ journal/ settings/
    api/account/delete/                      server-only account deletion (secret key)
    manifest.ts, icon.svg, apple-icon.png    PWA
  components/               UI (one file per screen + ui.tsx kit + providers.tsx)
  lib/
    supabase/               browser + server clients
    data.ts                 React Query hooks (every read/write goes to Supabase; RLS-scoped)
    progress.ts             habit adherence + goal progress rules (pure functions)
    saver.ts                auto-save queue (debounce, per-key ordering, retry, offline re-try)
    backup.ts               JSON/CSV export, validated import
    dates.ts                calendar-day helpers in the user's timezone
    i18n/dict.ts            Arabic + English strings
supabase/migrations/        schema, RLS, triggers, RPCs
```

**Data flow.** Pages are client components that read and write through the browser Supabase client. Security does not depend on the client: every table has RLS (`user_id = auth.uid()`), and triggers reject links to another user's rows (for example, a goal whose parent belongs to someone else). The database is the only source of truth. `localStorage` holds just one thing: a temporary copy of unsaved check-in or journal text, removed once the cloud save succeeds.

**Dates and timezones.** Day-records (check-ins, habit logs, metric values, prayers, journal dates) are stored as plain `DATE` values: the calendar day in your timezone when you recorded it. Changing timezone later never moves past days; only "today" changes. Moments (`created_at`, `completed_at`, …) are `timestamptz`.

### Schema (Phase 1 tables in **bold**)

| Table | Purpose |
|---|---|
| **profiles** | language, timezone, theme, week start, check-in field config, AI consent flags |
| **life_areas** | editable, re-orderable, archivable areas |
| **goals** | 6-level hierarchy (`vision → annual → quarterly → monthly → weekly → daily`), measurement type, start/target/current value, status, priority |
| **goal_milestones**, **goal_progress_log** | milestones, plus a dated history of every value update |
| **habits** | schedule (`daily`, `weekdays`, `weekly_count`), build/reduce, boolean/count/minutes/number, status |
| **habit_versions** | trigger-written rule history: editing a target or pausing applies from today, so past days keep their old rule |
| **habit_logs**, **goal_habits** | one value per habit per day; goal ↔ habit links |
| **metrics**, **metric_values** | custom check-in numbers (study hours, business hours, …) |
| **prayer_logs** | five prayers: on time / late / made up / not prayed (no streaks, no reminders) |
| **daily_checkins** | mood, energy, focus, sleep, six optional reflection fields, draft/complete |
| **journal_entries** | free journal with tags and life area |
| projects, tasks | Phase 2 (schema only) |
| universities, semesters, courses, course_semester_moves, course_items, study_sessions | Phase 2 (schema only; onboarding already stores the university and modules) |
| skills, skill_resources, skill_logs, skill_goals, reviews | Phase 2 (schema only) |
| businesses, business_entries (revenue/cost/refund; profit is derived), business_experiments (evidence level: assumption → verified) | Phase 3 (schema only; onboarding stores one business) |
| finance_accounts, finance_transactions (transfers paired, excluded from income/expense), budgets, debts, work_shifts | Phase 3 (schema only) |
| workouts, workout_sets, body_measurements, meals, meal_plan_items, grocery_items | Phase 3 (schema only) |
| contacts, social_interactions, decisions | Phase 3 (schema only) |

### Progress rules (`src/lib/progress.ts`)
- Habit adherence = completed ÷ **scheduled opportunities** under the rule in force on each day. Days when the habit was paused, or before it started, don't count.
- Today only counts once it's done; there's no penalty for a day still in progress.
- "X times per week" habits are judged per finished week (prorated for a partial first week). The current week is shown separately as `done/target`.
- Goals show a percentage only when it means something: numeric/financial (`(current − start) ÷ (target − start)`), percentage, milestone share, or linked-habit adherence for frequency goals. Otherwise they show "n/m sub-goals completed" or just the status. There is no combined "life score".

---

## 3. Status

### Implemented (Phase 1)
- Email/password sign-up with email confirmation, sign-in, sign-out, password reset by email link, password change. Sessions persist across reloads and devices.
- Onboarding: confirm the eight life areas, five long-term goals (target 2029-12-31), Universität Duisburg-Essen and its five modules (marking your current focus), a business name, starter habits (gym 4×/week, Quran, adhkar, plus optional ones), custom check-in numbers, check-in fields, language and timezone. Everything is created in one transaction, with no invented history.
- Life areas: create, rename, describe, recolor, reorder, archive/restore, delete (with confirmation).
- Goals: full hierarchy with tree view; filters by area/status/archived; detail page with milestones, value history, sub-goals, linked habits, notes; complete/reopen/archive/delete.
- Habits: create/edit/pause/resume/archive/delete; three schedule types; build or reduce; weekly progress; 4-week and 12-week adherence; 12-week history grid; versioned targets.
- Daily check-in: habits (tap to complete, or a number), prayers, custom numbers with +/− buttons, mood/energy/focus scales, sleep, six optional reflection fields. Auto-save with a visible status, backed by a save queue: newer saves always win, failed saves retry, and saves resume when the connection returns, with a device copy of unsaved text. Draft/complete state, a "not recorded" badge, any past day editable, future days blocked.
- Journal: entries (date, title, body, tags, area, mood) plus all check-in reflections in one searchable timeline; edit and delete with confirmation. Nothing is ever deleted automatically.
- Overview: today's priorities (check-in state, habits due, daily/weekly goals), progress (long-term goals, this week's habits), needs attention (overdue goals, milestones due within 7 days, weekly habits behind pace, days missing a check-in).
- Settings: profile, language, theme (dark/light/system), timezone, week start, check-in field customization, custom number fields, JSON export of everything, CSV export per table, JSON import (validated; never overwrites; skips duplicates; restores habit rule history), AI consent toggles (stored only), delete all data, delete account.
- Arabic RTL throughout (logical CSS properties, `dir="auto"` on user text), English option, mobile bottom navigation (Today / Goals / Progress / Journal / More), desktop sidebar, PWA manifest and icons.

### Not implemented yet
- **Phase 2:** Projects & Tasks UI (weekly planning, subtasks, recurring tasks), University tracking UI (semesters, ECTS, grades, exam readiness, moving courses between semesters), Skills UI (learning cycle), weekly/monthly Reviews, the Analytics page with Recharts charts. The desktop sidebar lists these under "Coming in later phases" as plain text, not buttons.
- **Phase 3:** Business tracking UI, personal finance, meal planner and grocery list, decision journal, advanced analytics, the AI reflection assistant (only the consent toggles exist).
- Push/email reminders: habits store a reminder preference, but nothing is sent yet.
- Offline mode: there's no service worker. The app needs a connection to load; unsaved check-in text survives on the device and is uploaded when the connection returns.

### Verified so far
- All four migrations apply cleanly on Postgres (tested in-process with PGlite, with Supabase's `auth` schema stubbed). 27 SQL checks passed: automatic profile creation, the onboarding RPC (and its double-submit guard), **cross-user isolation** (another user can't read, update, insert as you, log against your habit, or parent to your goal), anonymous access sees nothing, goal-cycle prevention, habit rule versioning, check-in upsert per day, `completed_at` stamping, version import limited to your own habits, `delete_all_my_data` only touching the caller, and cascade on account deletion.
- 13 unit checks of the progress rules (paused days, unfinished today, weekly targets, changed targets, reduce habits, weekday schedules, goal percentages with no invented values).
- `tsc`, ESLint and `next build` are clean. In the browser: login and signup render correctly in Arabic RTL and English LTR, on desktop and mobile.

### Still to verify against your real Supabase project
The authenticated screens haven't been exercised end-to-end, because that needs a live Supabase project. The checklist from the brief still to run: registration and confirmation email, logout/login persistence, CRUD on every screen, check-in saving and editing past days, weekly numbers, a second account's isolation through the real API, RTL on every screen, mobile usability, export and re-import, reload without data loss.
