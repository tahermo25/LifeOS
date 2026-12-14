-- =====================================================================
-- LifeOS — core schema (Phase 1)
-- profiles, life areas, goals (+milestones, progress log, links),
-- habits (+versioned schedules, logs), metrics, prayers, daily check-ins,
-- journal. Every user-owned table has RLS: a row is visible / writable
-- only when user_id = auth.uid().
--
-- Date conventions
--   * "Day" records (check-ins, habit logs, metric values, prayers,
--     journal entry_date) use a plain DATE = the calendar day in the
--     user's timezone at the moment it was recorded. Changing timezone
--     later never moves a past day.
--   * Moments (created_at, updated_at, completed_at …) are timestamptz.
-- =====================================================================

-- gen_random_uuid() is built into Postgres 13+.

-- ---------- helpers ---------------------------------------------------

create or replace function public.set_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end $$;


-- ---------- profiles --------------------------------------------------

create table public.profiles (
  id               uuid primary key references auth.users(id) on delete cascade,
  display_name     text check (char_length(display_name) <= 80),
  language         text not null default 'ar' check (language in ('ar','en')),
  timezone         text not null default 'Europe/Berlin' check (char_length(timezone) between 1 and 64),
  theme            text not null default 'dark' check (theme in ('dark','light','system')),
  week_starts_on   smallint not null default 1 check (week_starts_on between 0 and 6), -- 0=Sun 1=Mon
  checkin_config   jsonb not null default
                     '{"show_prayers":true,"show_scales":true,"show_reflection":true,"show_sleep":true}'::jsonb,
  ai_enabled       boolean not null default false,
  ai_include_journal boolean not null default false,
  onboarded_at     timestamptz,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);

create trigger profiles_updated before update on public.profiles
  for each row execute function public.set_updated_at();

-- Today's date in the calling user's timezone (falls back to Berlin).
create or replace function public.user_today(p_user uuid)
returns date language sql stable security definer set search_path = public as $$
  select (now() at time zone coalesce(
            (select timezone from public.profiles where id = p_user),
            'Europe/Berlin'))::date
$$;

-- Create the profile row automatically when an auth user is created.
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, display_name)
  values (new.id, nullif(new.raw_user_meta_data->>'display_name', ''))
  on conflict (id) do nothing;
  return new;
end $$;

create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------- life areas ------------------------------------------------

create table public.life_areas (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users(id) on delete cascade,
  template_key text,                       -- 'university','business',… for seeded areas
  name        text not null check (char_length(name) between 1 and 80),
  description text check (char_length(description) <= 2000),
  icon        text not null default 'circle' check (char_length(icon) <= 40),
  color       text not null default '#5B8DEF' check (color ~ '^#[0-9A-Fa-f]{6}$'),
  sort_order  int not null default 0,
  archived_at timestamptz,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index life_areas_user_idx on public.life_areas (user_id, sort_order);
create unique index life_areas_template_uq on public.life_areas (user_id, template_key) where template_key is not null;
create trigger life_areas_updated before update on public.life_areas
  for each row execute function public.set_updated_at();

-- ---------- goals -----------------------------------------------------

create type public.goal_level as enum ('vision','annual','quarterly','monthly','weekly','daily');
create type public.goal_status as enum ('not_started','active','on_hold','completed','abandoned');
create type public.measurement_type as enum ('numeric','percentage','milestones','binary','frequency','financial');

create table public.goals (
  id               uuid primary key default gen_random_uuid(),
  user_id          uuid not null default auth.uid() references auth.users(id) on delete cascade,
  life_area_id     uuid references public.life_areas(id) on delete set null,
  parent_id        uuid references public.goals(id) on delete set null,
  level            public.goal_level not null,
  title            text not null check (char_length(title) between 1 and 200),
  description      text check (char_length(description) <= 5000),
  start_date       date,
  target_date      date,
  status           public.goal_status not null default 'not_started',
  priority         smallint not null default 2 check (priority between 1 and 4), -- 1 = highest
  measurement_type public.measurement_type not null default 'milestones',
  start_value      numeric not null default 0,
  target_value     numeric,
  current_value    numeric,
  unit             text check (char_length(unit) <= 30),
  currency         text check (currency ~ '^[A-Z]{3}$'),
  notes            text check (char_length(notes) <= 20000),
  sort_order       int not null default 0,
  completed_at     timestamptz,
  archived_at      timestamptz,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  check (parent_id is null or parent_id <> id),
  check (target_date is null or start_date is null or target_date >= start_date)
);
create index goals_user_idx on public.goals (user_id, level, status);
create index goals_parent_idx on public.goals (parent_id);
create trigger goals_updated before update on public.goals
  for each row execute function public.set_updated_at();

-- A parent goal must belong to the same user (RLS alone would allow
-- referencing another user's id blindly by uuid).
create or replace function public.goals_check_parent()
returns trigger language plpgsql as $$
begin
  if new.parent_id is not null and not exists (
       select 1 from public.goals g where g.id = new.parent_id and g.user_id = new.user_id) then
    raise exception 'parent goal not found';
  end if;
  if new.life_area_id is not null and not exists (
       select 1 from public.life_areas a where a.id = new.life_area_id and a.user_id = new.user_id) then
    raise exception 'life area not found';
  end if;
  -- prevent cycles
  if new.parent_id is not null and exists (
       with recursive up as (
         select id, parent_id from public.goals where id = new.parent_id
         union all
         select g.id, g.parent_id from public.goals g join up on g.id = up.parent_id
       ) select 1 from up where up.id = new.id) then
    raise exception 'goal hierarchy cycle';
  end if;
  if new.status = 'completed' and new.completed_at is null then
    new.completed_at := now();
  elsif new.status <> 'completed' then
    new.completed_at := null;
  end if;
  return new;
end $$;
create trigger goals_check_parent before insert or update on public.goals
  for each row execute function public.goals_check_parent();

create table public.goal_milestones (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null default auth.uid() references auth.users(id) on delete cascade,
  goal_id      uuid not null references public.goals(id) on delete cascade,
  title        text not null check (char_length(title) between 1 and 200),
  due_date     date,
  completed_at timestamptz,
  sort_order   int not null default 0,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
create index goal_milestones_goal_idx on public.goal_milestones (goal_id, sort_order);
create trigger goal_milestones_updated before update on public.goal_milestones
  for each row execute function public.set_updated_at();

-- Every manual value update is logged, so a goal's history is never lost.
create table public.goal_progress_log (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users(id) on delete cascade,
  goal_id     uuid not null references public.goals(id) on delete cascade,
  recorded_on date not null,
  value       numeric not null,
  note        text check (char_length(note) <= 2000),
  created_at  timestamptz not null default now()
);
create index goal_progress_log_goal_idx on public.goal_progress_log (goal_id, recorded_on);

-- ---------- habits ----------------------------------------------------

create type public.habit_kind as enum ('build','reduce');
create type public.habit_measure as enum ('boolean','count','minutes','numeric');
create type public.habit_schedule as enum ('daily','weekdays','weekly_count');
create type public.habit_status as enum ('active','paused','archived');

create table public.habits (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null default auth.uid() references auth.users(id) on delete cascade,
  life_area_id  uuid references public.life_areas(id) on delete set null,
  template_key  text,
  name          text not null check (char_length(name) between 1 and 120),
  description   text check (char_length(description) <= 2000),
  kind          public.habit_kind not null default 'build',
  measure       public.habit_measure not null default 'boolean',
  unit          text check (char_length(unit) <= 30),
  schedule      public.habit_schedule not null default 'daily',
  schedule_days smallint[] not null default '{}',        -- 0=Sun … 6=Sat, for 'weekdays'
  weekly_target smallint check (weekly_target between 1 and 7), -- for 'weekly_count'
  daily_target  numeric check (daily_target >= 0),       -- for count/minutes/numeric
  start_date    date not null default current_date,
  end_date      date,
  status        public.habit_status not null default 'active',
  reminder_enabled boolean not null default false,
  reminder_time time,
  show_in_checkin boolean not null default true,
  sort_order    int not null default 0,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  check (end_date is null or end_date >= start_date),
  check (schedule <> 'weekdays' or cardinality(schedule_days) > 0),
  check (schedule <> 'weekly_count' or weekly_target is not null),
  check (schedule_days <@ array[0,1,2,3,4,5,6]::smallint[])
);
create index habits_user_idx on public.habits (user_id, status, sort_order);
create unique index habits_template_uq on public.habits (user_id, template_key) where template_key is not null;
create trigger habits_updated before update on public.habits
  for each row execute function public.set_updated_at();

-- Versioned rules: a new row is written whenever schedule / target /
-- status changes. Adherence for a past day uses the version that was in
-- force on that day, so editing a habit never rewrites its history.
create table public.habit_versions (
  id             uuid primary key default gen_random_uuid(),
  user_id        uuid not null references auth.users(id) on delete cascade,
  habit_id       uuid not null references public.habits(id) on delete cascade,
  effective_from date not null,
  kind           public.habit_kind not null,
  measure        public.habit_measure not null,
  schedule       public.habit_schedule not null,
  schedule_days  smallint[] not null,
  weekly_target  smallint,
  daily_target   numeric,
  status         public.habit_status not null,
  created_at     timestamptz not null default now(),
  unique (habit_id, effective_from)
);
create index habit_versions_habit_idx on public.habit_versions (habit_id, effective_from);

create or replace function public.habits_write_version()
returns trigger language plpgsql security definer set search_path = public as $$
declare d date;
begin
  if tg_op = 'UPDATE' and
     new.kind is not distinct from old.kind and
     new.measure is not distinct from old.measure and
     new.schedule is not distinct from old.schedule and
     new.schedule_days is not distinct from old.schedule_days and
     new.weekly_target is not distinct from old.weekly_target and
     new.daily_target is not distinct from old.daily_target and
     new.status is not distinct from old.status then
    return new;
  end if;
  d := case when tg_op = 'INSERT' then least(new.start_date, public.user_today(new.user_id))
            else public.user_today(new.user_id) end;
  insert into public.habit_versions
    (user_id, habit_id, effective_from, kind, measure, schedule, schedule_days,
     weekly_target, daily_target, status)
  values
    (new.user_id, new.id, d, new.kind, new.measure, new.schedule, new.schedule_days,
     new.weekly_target, new.daily_target, new.status)
  on conflict (habit_id, effective_from) do update set
     kind = excluded.kind, measure = excluded.measure, schedule = excluded.schedule,
     schedule_days = excluded.schedule_days, weekly_target = excluded.weekly_target,
     daily_target = excluded.daily_target, status = excluded.status;
  return new;
end $$;
create trigger habits_version after insert or update on public.habits
  for each row execute function public.habits_write_version();

create table public.habit_logs (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null default auth.uid() references auth.users(id) on delete cascade,
  habit_id   uuid not null references public.habits(id) on delete cascade,
  log_date   date not null,
  value      numeric not null default 1 check (value >= 0),
  note       text check (char_length(note) <= 2000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (habit_id, log_date)
);
create index habit_logs_user_date_idx on public.habit_logs (user_id, log_date);
create trigger habit_logs_updated before update on public.habit_logs
  for each row execute function public.set_updated_at();

create table public.goal_habits (
  user_id  uuid not null default auth.uid() references auth.users(id) on delete cascade,
  goal_id  uuid not null references public.goals(id) on delete cascade,
  habit_id uuid not null references public.habits(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (goal_id, habit_id)
);

-- ---------- custom metrics -------------------------------------------

create type public.metric_input as enum ('number','scale','boolean');

create table public.metrics (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null default auth.uid() references auth.users(id) on delete cascade,
  life_area_id  uuid references public.life_areas(id) on delete set null,
  template_key  text,          -- 'study_hours','business_hours','sleep_hours','screen_time'…
  name          text not null check (char_length(name) between 1 and 80),
  unit          text check (char_length(unit) <= 30),
  input_type    public.metric_input not null default 'number',
  min_value     numeric,
  max_value     numeric,
  step          numeric not null default 0.5 check (step > 0),
  show_in_checkin boolean not null default true,
  sort_order    int not null default 0,
  archived_at   timestamptz,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create unique index metrics_template_uq on public.metrics (user_id, template_key) where template_key is not null;
create trigger metrics_updated before update on public.metrics
  for each row execute function public.set_updated_at();

create table public.metric_values (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null default auth.uid() references auth.users(id) on delete cascade,
  metric_id  uuid not null references public.metrics(id) on delete cascade,
  value_date date not null,
  value      numeric not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (metric_id, value_date)
);
create index metric_values_user_date_idx on public.metric_values (user_id, value_date);
create trigger metric_values_updated before update on public.metric_values
  for each row execute function public.set_updated_at();

-- ---------- prayers ---------------------------------------------------
-- Each prayer: null = not recorded, 'on_time', 'late', 'qada' (made up),
-- 'missed'. No streak-shaming; this is a private log.

create table public.prayer_logs (
  id        uuid primary key default gen_random_uuid(),
  user_id   uuid not null default auth.uid() references auth.users(id) on delete cascade,
  log_date  date not null,
  fajr      text check (fajr    in ('on_time','late','qada','missed')),
  dhuhr     text check (dhuhr   in ('on_time','late','qada','missed')),
  asr       text check (asr     in ('on_time','late','qada','missed')),
  maghrib   text check (maghrib in ('on_time','late','qada','missed')),
  isha      text check (isha    in ('on_time','late','qada','missed')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, log_date)
);
create trigger prayer_logs_updated before update on public.prayer_logs
  for each row execute function public.set_updated_at();

-- ---------- daily check-ins ------------------------------------------

create table public.daily_checkins (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid not null default auth.uid() references auth.users(id) on delete cascade,
  checkin_date    date not null,
  status          text not null default 'draft' check (status in ('draft','complete')),
  mood            smallint check (mood between 1 and 5),
  energy          smallint check (energy between 1 and 5),
  focus           smallint check (focus between 1 and 5),
  sleep_hours     numeric check (sleep_hours between 0 and 24),
  happened        text check (char_length(happened) <= 20000),
  went_well       text check (char_length(went_well) <= 20000),
  problems        text check (char_length(problems) <= 20000),
  on_mind         text check (char_length(on_mind) <= 20000),
  learned         text check (char_length(learned) <= 20000),
  change_tomorrow text check (char_length(change_tomorrow) <= 20000),
  completed_at    timestamptz,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  unique (user_id, checkin_date)
);
create trigger daily_checkins_updated before update on public.daily_checkins
  for each row execute function public.set_updated_at();

-- completed_at is stamped when a day is marked complete, cleared on reopen.
create or replace function public.checkins_completed_at()
returns trigger language plpgsql as $$
begin
  if new.status = 'complete' and (tg_op = 'INSERT' or old.status is distinct from 'complete') then
    new.completed_at := now();
  elsif new.status <> 'complete' then
    new.completed_at := null;
  elsif tg_op = 'UPDATE' then
    new.completed_at := old.completed_at;
  end if;
  return new;
end $$;
create trigger daily_checkins_completed before insert or update on public.daily_checkins
  for each row execute function public.checkins_completed_at();

-- ---------- journal ---------------------------------------------------

create table public.journal_entries (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null default auth.uid() references auth.users(id) on delete cascade,
  entry_date   date not null,
  title        text check (char_length(title) <= 200),
  body         text not null default '' check (char_length(body) <= 100000),
  life_area_id uuid references public.life_areas(id) on delete set null,
  tags         text[] not null default '{}',
  mood         smallint check (mood between 1 and 5),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
create index journal_entries_user_date_idx on public.journal_entries (user_id, entry_date desc);
create trigger journal_entries_updated before update on public.journal_entries
  for each row execute function public.set_updated_at();

-- ---------- cross-owner guards ---------------------------------------
-- A child row must point at a parent owned by the same user.

create or replace function public.assert_same_owner()
returns trigger language plpgsql as $$
declare parent_table text := tg_argv[0]; parent_col text := tg_argv[1]; ok boolean; ref uuid;
begin
  ref := (to_jsonb(new) ->> parent_col)::uuid;
  if ref is null then return new; end if;
  execute format('select exists(select 1 from public.%I where id = $1 and user_id = $2)', parent_table)
    into ok using ref, new.user_id;
  if not ok then raise exception '% not found', parent_table; end if;
  return new;
end $$;

create trigger gm_owner  before insert or update on public.goal_milestones   for each row execute function public.assert_same_owner('goals','goal_id');
create trigger gpl_owner before insert or update on public.goal_progress_log for each row execute function public.assert_same_owner('goals','goal_id');
create trigger gh_owner1 before insert or update on public.goal_habits       for each row execute function public.assert_same_owner('goals','goal_id');
create trigger gh_owner2 before insert or update on public.goal_habits       for each row execute function public.assert_same_owner('habits','habit_id');
create trigger hl_owner  before insert or update on public.habit_logs        for each row execute function public.assert_same_owner('habits','habit_id');
create trigger h_area    before insert or update on public.habits            for each row execute function public.assert_same_owner('life_areas','life_area_id');
create trigger m_area    before insert or update on public.metrics           for each row execute function public.assert_same_owner('life_areas','life_area_id');
create trigger mv_owner  before insert or update on public.metric_values     for each row execute function public.assert_same_owner('metrics','metric_id');
create trigger je_area   before insert or update on public.journal_entries   for each row execute function public.assert_same_owner('life_areas','life_area_id');

-- ---------- row-level security ---------------------------------------

alter table public.profiles enable row level security;
create policy profiles_select on public.profiles for select to authenticated using (id = (select auth.uid()));
create policy profiles_update on public.profiles for update to authenticated using (id = (select auth.uid())) with check (id = (select auth.uid()));

do $$
declare t text;
begin
  foreach t in array array['life_areas','goals','goal_milestones','goal_progress_log','habits',
                           'habit_logs','goal_habits','metrics','metric_values','prayer_logs',
                           'daily_checkins','journal_entries']
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy %I on public.%I for all to authenticated
                      using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()))',
                   t || '_owner', t);
  end loop;
end $$;

-- habit_versions are written only by the trigger; users may read their own.
alter table public.habit_versions enable row level security;
create policy habit_versions_select on public.habit_versions for select to authenticated
  using (user_id = (select auth.uid()));

-- user_today is security definer; only expose it for the caller's own id.
revoke execute on function public.user_today(uuid) from public, anon;
