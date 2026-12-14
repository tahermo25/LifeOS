-- =====================================================================
-- LifeOS — data controls: restore habit rule history from a backup, and
-- delete all of the caller's data (keeps the account).
-- =====================================================================

-- habit_versions are trigger-written; restoring a backup needs the old
-- rule history back. Only rows for habits the caller owns are accepted.
-- A version with the same date is replaced by the backup's copy (the
-- habits insert trigger writes a placeholder version for the start date).
create or replace function public.import_habit_versions(p jsonb)
returns int
language plpgsql
security definer
set search_path = public
as $$
declare uid uuid := auth.uid(); n int;
begin
  if uid is null then raise exception 'not authenticated'; end if;
  insert into habit_versions (user_id, habit_id, effective_from, kind, measure, schedule, schedule_days, weekly_target, daily_target, status)
  select uid, (e->>'habit_id')::uuid, (e->>'effective_from')::date,
         (e->>'kind')::habit_kind, (e->>'measure')::habit_measure, (e->>'schedule')::habit_schedule,
         coalesce((select array_agg(x::smallint) from jsonb_array_elements_text(e->'schedule_days') x), '{}'),
         nullif(e->>'weekly_target','')::smallint, nullif(e->>'daily_target','')::numeric,
         (e->>'status')::habit_status
  from jsonb_array_elements(p) e
  where exists (select 1 from habits h where h.id = (e->>'habit_id')::uuid and h.user_id = uid)
  on conflict (habit_id, effective_from) do update set
    kind = excluded.kind, measure = excluded.measure, schedule = excluded.schedule,
    schedule_days = excluded.schedule_days, weekly_target = excluded.weekly_target,
    daily_target = excluded.daily_target, status = excluded.status;
  get diagnostics n = row_count;
  return n;
end $$;
revoke execute on function public.import_habit_versions(jsonb) from public, anon;
grant execute on function public.import_habit_versions(jsonb) to authenticated;

-- Deletes every LifeOS record of the caller in one transaction and sends
-- them back to onboarding. The auth account itself is kept.
create or replace function public.delete_all_my_data()
returns void
language plpgsql
security invoker
set search_path = public
as $$
declare uid uuid := auth.uid(); t text;
begin
  if uid is null then raise exception 'not authenticated'; end if;
  foreach t in array array[
    'social_interactions','contacts','grocery_items','meal_plan_items','meals','body_measurements',
    'workout_sets','workouts','work_shifts','debts','budgets','finance_transactions','finance_accounts',
    'business_experiments','business_entries','decisions','businesses','reviews','skill_goals','skill_logs',
    'skill_resources','skills','tasks','projects','study_sessions','course_items','course_semester_moves',
    'courses','semesters','universities','journal_entries','daily_checkins','prayer_logs','metric_values',
    'metrics','goal_habits','habit_logs','habits','goal_progress_log','goal_milestones','goals','life_areas']
  loop
    execute format('delete from public.%I where user_id = $1', t) using uid;
  end loop;
  update profiles set onboarded_at = null where id = uid;
end $$;
revoke execute on function public.delete_all_my_data() from public, anon;
grant execute on function public.delete_all_my_data() to authenticated;
