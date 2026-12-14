-- =====================================================================
-- LifeOS — schema for Phase 2 & 3 features.
-- Tables exist now so onboarding can store the university and business,
-- and so later phases build on a stable model. UI for most of these is
-- NOT implemented yet (see README "Status").
-- =====================================================================

-- ---------- projects & tasks (Phase 2) -------------------------------

create table public.projects (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null default auth.uid() references auth.users(id) on delete cascade,
  life_area_id uuid references public.life_areas(id) on delete set null,
  goal_id      uuid references public.goals(id) on delete set null,
  name         text not null check (char_length(name) between 1 and 200),
  description  text check (char_length(description) <= 10000),
  status       text not null default 'planned' check (status in ('planned','active','on_hold','done','cancelled')),
  start_date   date,
  target_date  date,
  archived_at  timestamptz,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

create table public.tasks (
  id               uuid primary key default gen_random_uuid(),
  user_id          uuid not null default auth.uid() references auth.users(id) on delete cascade,
  project_id       uuid references public.projects(id) on delete set null,
  parent_task_id   uuid references public.tasks(id) on delete cascade,
  goal_id          uuid references public.goals(id) on delete set null,
  life_area_id     uuid references public.life_areas(id) on delete set null,
  title            text not null check (char_length(title) between 1 and 300),
  notes            text check (char_length(notes) <= 10000),
  status           text not null default 'todo' check (status in ('todo','in_progress','done','cancelled')),
  priority         smallint not null default 2 check (priority between 1 and 4),
  due_date         date,
  planned_date     date,           -- the day it is scheduled into (weekly planning)
  estimate_minutes int check (estimate_minutes >= 0),
  actual_minutes   int check (actual_minutes >= 0),
  recurrence       jsonb,          -- e.g. {"freq":"weekly","days":[1,3]}
  recurrence_source_id uuid references public.tasks(id) on delete set null,
  completed_at     timestamptz,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);
create index tasks_user_planned_idx on public.tasks (user_id, planned_date);

-- ---------- university (Phase 2) -------------------------------------

create table public.universities (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name          text not null check (char_length(name) between 1 and 200),
  degree        text check (char_length(degree) <= 200),
  required_ects numeric not null default 180 check (required_ects > 0),
  start_date    date,
  expected_graduation date,
  archived_at   timestamptz,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

create table public.semesters (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null default auth.uid() references auth.users(id) on delete cascade,
  university_id uuid not null references public.universities(id) on delete cascade,
  name          text not null check (char_length(name) between 1 and 80),  -- e.g. "WiSe 2026/27"
  start_date    date,
  end_date      date,
  sort_order    int not null default 0,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

create table public.courses (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null default auth.uid() references auth.users(id) on delete cascade,
  university_id uuid not null references public.universities(id) on delete cascade,
  semester_id   uuid references public.semesters(id) on delete set null,
  name          text not null check (char_length(name) between 1 and 200),
  code          text check (char_length(code) <= 40),
  ects          numeric check (ects >= 0),
  status        text not null default 'planned' check (status in ('planned','active','passed','failed','postponed','dropped')),
  is_focus      boolean not null default false,
  grade         numeric check (grade between 1 and 5),
  exam_date     date,
  readiness     smallint check (readiness between 0 and 100),
  notes         text check (char_length(notes) <= 10000),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

-- Moving a course between semesters keeps an audit trail.
create table public.course_semester_moves (
  id               uuid primary key default gen_random_uuid(),
  user_id          uuid not null default auth.uid() references auth.users(id) on delete cascade,
  course_id        uuid not null references public.courses(id) on delete cascade,
  from_semester_id uuid references public.semesters(id) on delete set null,
  to_semester_id   uuid references public.semesters(id) on delete set null,
  reason           text check (char_length(reason) <= 2000),
  moved_at         timestamptz not null default now()
);

create table public.course_items (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null default auth.uid() references auth.users(id) on delete cascade,
  course_id    uuid not null references public.courses(id) on delete cascade,
  kind         text not null check (kind in ('lecture','exercise','assignment','exam','other')),
  title        text not null check (char_length(title) between 1 and 200),
  due_date     date,
  completed_at timestamptz,
  score        numeric,
  max_score    numeric,
  sort_order   int not null default 0,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

create table public.study_sessions (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null default auth.uid() references auth.users(id) on delete cascade,
  course_id    uuid references public.courses(id) on delete set null,
  session_date date not null,
  minutes      int not null check (minutes between 1 and 1440),
  notes        text check (char_length(notes) <= 5000),
  created_at   timestamptz not null default now()
);

-- ---------- skills (Phase 2) -----------------------------------------

create table public.skills (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null default auth.uid() references auth.users(id) on delete cascade,
  life_area_id  uuid references public.life_areas(id) on delete set null,
  name          text not null check (char_length(name) between 1 and 120),
  description   text check (char_length(description) <= 5000),
  current_level smallint not null default 0 check (current_level between 0 and 10),
  target_level  smallint not null default 5 check (target_level between 0 and 10),
  stage         text not null default 'learn' check (stage in ('learn','practice','apply','evaluate','improve')),
  archived_at   timestamptz,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

create table public.skill_resources (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null default auth.uid() references auth.users(id) on delete cascade,
  skill_id     uuid not null references public.skills(id) on delete cascade,
  kind         text not null default 'other' check (kind in ('book','course','video','article','project','other')),
  title        text not null check (char_length(title) between 1 and 300),
  url          text check (char_length(url) <= 2000),
  status       text not null default 'todo' check (status in ('todo','in_progress','done')),
  completed_at timestamptz,
  created_at   timestamptz not null default now()
);

create table public.skill_logs (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null default auth.uid() references auth.users(id) on delete cascade,
  skill_id   uuid not null references public.skills(id) on delete cascade,
  log_date   date not null,
  stage      text not null check (stage in ('learn','practice','apply','evaluate','improve')),
  minutes    int check (minutes between 0 and 1440),
  notes      text check (char_length(notes) <= 5000),
  created_at timestamptz not null default now()
);

create table public.skill_goals (
  user_id  uuid not null default auth.uid() references auth.users(id) on delete cascade,
  skill_id uuid not null references public.skills(id) on delete cascade,
  goal_id  uuid not null references public.goals(id) on delete cascade,
  primary key (skill_id, goal_id)
);

-- ---------- reviews (Phase 2) ----------------------------------------

create table public.reviews (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null default auth.uid() references auth.users(id) on delete cascade,
  kind         text not null check (kind in ('weekly','monthly')),
  period_start date not null,
  period_end   date not null,
  what_worked  text check (char_length(what_worked) <= 20000),
  what_didnt   text check (char_length(what_didnt) <= 20000),
  change_next  text check (char_length(change_next) <= 20000),
  summary      text check (char_length(summary) <= 50000),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  unique (user_id, kind, period_start)
);

-- ---------- business (Phase 3) ---------------------------------------

create table public.businesses (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name        text not null check (char_length(name) between 1 and 120),
  description text check (char_length(description) <= 5000),
  currency    text not null default 'USD' check (currency ~ '^[A-Z]{3}$'),
  status      text not null default 'active' check (status in ('idea','active','paused','closed')),
  archived_at timestamptz,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

-- Revenue, costs and refunds are separate kinds; profit is derived
-- (revenue − refunds − costs), never stored.
create table public.business_entries (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users(id) on delete cascade,
  business_id uuid not null references public.businesses(id) on delete cascade,
  entry_date  date not null,
  kind        text not null check (kind in ('revenue','cost','refund')),
  category    text check (char_length(category) <= 80),   -- ads, COGS, shipping, software…
  amount      numeric not null check (amount >= 0),
  currency    text not null check (currency ~ '^[A-Z]{3}$'),
  notes       text check (char_length(notes) <= 5000),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create table public.business_experiments (
  id             uuid primary key default gen_random_uuid(),
  user_id        uuid not null default auth.uid() references auth.users(id) on delete cascade,
  business_id    uuid not null references public.businesses(id) on delete cascade,
  title          text not null check (char_length(title) between 1 and 200),
  kind           text not null default 'ad' check (kind in ('ad','offer','pricing','landing_page','market_research','customer_research','other')),
  hypothesis     text check (char_length(hypothesis) <= 5000),
  start_date     date,
  end_date       date,
  status         text not null default 'planned' check (status in ('planned','running','done','cancelled')),
  spend          numeric check (spend >= 0),
  metrics        jsonb not null default '{}'::jsonb,  -- {"clicks":…,"orders":…,"cvr":…}
  result         text check (char_length(result) <= 10000),
  evidence_level text not null default 'assumption' check (evidence_level in ('assumption','anecdotal','measured','verified')),
  learnings      text check (char_length(learnings) <= 10000),
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);

-- ---------- personal finance (Phase 3) -------------------------------

create table public.finance_accounts (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name            text not null check (char_length(name) between 1 and 80),
  kind            text not null check (kind in ('cash','checking','savings','credit','loan','investment','other')),
  scope           text not null default 'personal' check (scope in ('personal','business')),
  business_id     uuid references public.businesses(id) on delete set null,
  currency        text not null default 'EUR' check (currency ~ '^[A-Z]{3}$'),
  opening_balance numeric not null default 0,
  archived_at     timestamptz,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

-- amount is signed from the account's point of view. Transfers are two
-- rows sharing transfer_group and kind='transfer'; reports exclude them
-- from income/expense.
create table public.finance_transactions (
  id             uuid primary key default gen_random_uuid(),
  user_id        uuid not null default auth.uid() references auth.users(id) on delete cascade,
  account_id     uuid not null references public.finance_accounts(id) on delete cascade,
  tx_date        date not null,
  amount         numeric not null,
  kind           text not null check (kind in ('income','expense','transfer','adjustment')),
  category       text check (char_length(category) <= 80),
  transfer_group uuid,
  notes          text check (char_length(notes) <= 5000),
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  check (kind <> 'transfer' or transfer_group is not null)
);
create index finance_tx_user_date_idx on public.finance_transactions (user_id, tx_date);

create table public.budgets (
  id        uuid primary key default gen_random_uuid(),
  user_id   uuid not null default auth.uid() references auth.users(id) on delete cascade,
  month     date not null check (extract(day from month) = 1),
  scope     text not null default 'personal' check (scope in ('personal','business')),
  category  text not null check (char_length(category) <= 80),
  amount    numeric not null check (amount >= 0),
  currency  text not null default 'EUR' check (currency ~ '^[A-Z]{3}$'),
  unique (user_id, month, scope, category)
);

create table public.debts (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name          text not null check (char_length(name) between 1 and 120),
  creditor      text check (char_length(creditor) <= 120),
  principal     numeric not null check (principal >= 0),
  balance       numeric not null check (balance >= 0),
  currency      text not null default 'EUR' check (currency ~ '^[A-Z]{3}$'),
  interest_rate numeric,
  due_date      date,
  notes         text check (char_length(notes) <= 5000),
  closed_at     timestamptz,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

create table public.work_shifts (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users(id) on delete cascade,
  work_date   date not null,
  employer    text check (char_length(employer) <= 120),
  hours       numeric not null check (hours between 0 and 24),
  hourly_rate numeric check (hourly_rate >= 0),
  currency    text not null default 'EUR' check (currency ~ '^[A-Z]{3}$'),
  notes       text check (char_length(notes) <= 2000),
  created_at  timestamptz not null default now()
);

-- ---------- health & nutrition (Phase 3) -----------------------------

create table public.workouts (
  id               uuid primary key default gen_random_uuid(),
  user_id          uuid not null default auth.uid() references auth.users(id) on delete cascade,
  workout_date     date not null,
  kind             text check (char_length(kind) <= 80),
  duration_minutes int check (duration_minutes between 0 and 1440),
  notes            text check (char_length(notes) <= 5000),
  created_at       timestamptz not null default now()
);

create table public.workout_sets (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null default auth.uid() references auth.users(id) on delete cascade,
  workout_id uuid not null references public.workouts(id) on delete cascade,
  exercise   text not null check (char_length(exercise) between 1 and 120),
  sets       smallint check (sets >= 0),
  reps       smallint check (reps >= 0),
  weight_kg  numeric check (weight_kg >= 0),
  sort_order int not null default 0
);

create table public.body_measurements (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null default auth.uid() references auth.users(id) on delete cascade,
  measured_on   date not null,
  weight_kg     numeric check (weight_kg between 20 and 400),
  body_fat_pct  numeric check (body_fat_pct between 0 and 100),
  notes         text check (char_length(notes) <= 2000),
  unique (user_id, measured_on)
);

create table public.meals (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name        text not null check (char_length(name) between 1 and 120),
  ingredients jsonb not null default '[]'::jsonb,  -- [{"name":"rice","qty":200,"unit":"g"}]
  calories    numeric check (calories >= 0),
  protein_g   numeric check (protein_g >= 0),
  notes       text check (char_length(notes) <= 5000),
  archived_at timestamptz,
  created_at  timestamptz not null default now()
);

create table public.meal_plan_items (
  id        uuid primary key default gen_random_uuid(),
  user_id   uuid not null default auth.uid() references auth.users(id) on delete cascade,
  plan_date date not null,
  slot      text not null check (slot in ('breakfast','lunch','dinner','snack')),
  meal_id   uuid not null references public.meals(id) on delete cascade,
  servings  numeric not null default 1 check (servings > 0)
);

create table public.grocery_items (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null default auth.uid() references auth.users(id) on delete cascade,
  week_start date not null,
  name       text not null check (char_length(name) between 1 and 120),
  qty        numeric,
  unit       text check (char_length(unit) <= 20),
  checked    boolean not null default false,
  from_plan  boolean not null default false
);

-- ---------- relationships (Phase 3) ----------------------------------

create table public.contacts (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name       text not null check (char_length(name) between 1 and 120),
  relation   text check (char_length(relation) <= 80),
  notes      text check (char_length(notes) <= 5000),
  archived_at timestamptz,
  created_at timestamptz not null default now()
);

create table public.social_interactions (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users(id) on delete cascade,
  contact_id  uuid references public.contacts(id) on delete set null,
  happened_on date not null,
  kind        text check (char_length(kind) <= 80),
  quality     smallint check (quality between 1 and 5),
  notes       text check (char_length(notes) <= 5000),
  created_at  timestamptz not null default now()
);

-- ---------- decision journal (Phase 3) -------------------------------

create table public.decisions (
  id               uuid primary key default gen_random_uuid(),
  user_id          uuid not null default auth.uid() references auth.users(id) on delete cascade,
  life_area_id     uuid references public.life_areas(id) on delete set null,
  business_id      uuid references public.businesses(id) on delete set null,
  title            text not null check (char_length(title) between 1 and 200),
  decided_on       date not null,
  context          text check (char_length(context) <= 20000),
  options          jsonb not null default '[]'::jsonb,
  reasoning        text check (char_length(reasoning) <= 20000),
  expected_outcome text check (char_length(expected_outcome) <= 10000),
  risks            text check (char_length(risks) <= 10000),
  review_date      date,
  actual_outcome   text check (char_length(actual_outcome) <= 10000),
  lessons          text check (char_length(lessons) <= 10000),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);

-- ---------- triggers, owner guards, RLS ------------------------------

do $$
declare t text;
begin
  foreach t in array array['projects','tasks','universities','semesters','courses','course_items',
                           'skills','reviews','businesses','business_entries','business_experiments',
                           'finance_accounts','finance_transactions','debts','decisions']
  loop
    execute format('create trigger %I before update on public.%I for each row execute function public.set_updated_at()',
                   t || '_updated', t);
  end loop;

  foreach t in array array['projects','tasks','universities','semesters','courses','course_semester_moves',
                           'course_items','study_sessions','skills','skill_resources','skill_logs','skill_goals',
                           'reviews','businesses','business_entries','business_experiments','finance_accounts',
                           'finance_transactions','budgets','debts','work_shifts','workouts','workout_sets',
                           'body_measurements','meals','meal_plan_items','grocery_items','contacts',
                           'social_interactions','decisions']
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy %I on public.%I for all to authenticated
                      using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()))',
                   t || '_owner', t);
  end loop;
end $$;

create trigger p_goal   before insert or update on public.projects for each row execute function public.assert_same_owner('goals','goal_id');
create trigger t_proj   before insert or update on public.tasks    for each row execute function public.assert_same_owner('projects','project_id');
create trigger t_parent before insert or update on public.tasks    for each row execute function public.assert_same_owner('tasks','parent_task_id');
create trigger t_goal   before insert or update on public.tasks    for each row execute function public.assert_same_owner('goals','goal_id');
create trigger s_uni    before insert or update on public.semesters for each row execute function public.assert_same_owner('universities','university_id');
create trigger c_uni    before insert or update on public.courses  for each row execute function public.assert_same_owner('universities','university_id');
create trigger c_sem    before insert or update on public.courses  for each row execute function public.assert_same_owner('semesters','semester_id');
create trigger ci_c     before insert or update on public.course_items for each row execute function public.assert_same_owner('courses','course_id');
create trigger ss_c     before insert or update on public.study_sessions for each row execute function public.assert_same_owner('courses','course_id');
create trigger sr_s     before insert or update on public.skill_resources for each row execute function public.assert_same_owner('skills','skill_id');
create trigger sl_s     before insert or update on public.skill_logs for each row execute function public.assert_same_owner('skills','skill_id');
create trigger be_b     before insert or update on public.business_entries for each row execute function public.assert_same_owner('businesses','business_id');
create trigger bx_b     before insert or update on public.business_experiments for each row execute function public.assert_same_owner('businesses','business_id');
create trigger ft_a     before insert or update on public.finance_transactions for each row execute function public.assert_same_owner('finance_accounts','account_id');
create trigger ws_w     before insert or update on public.workout_sets for each row execute function public.assert_same_owner('workouts','workout_id');
create trigger mp_m     before insert or update on public.meal_plan_items for each row execute function public.assert_same_owner('meals','meal_id');
create trigger si_c     before insert or update on public.social_interactions for each row execute function public.assert_same_owner('contacts','contact_id');
