-- =====================================================================
-- LifeOS — onboarding RPC.
-- Creates the user's confirmed templates in ONE transaction, so a
-- half-finished onboarding can never leave duplicates behind. Runs as
-- the caller (security invoker): RLS and owner guards still apply.
-- No historical progress is created — only empty, editable templates.
-- =====================================================================

create or replace function public.complete_onboarding(p jsonb)
returns void
language plpgsql
security invoker
set search_path = public
as $$
declare
  uid   uuid := auth.uid();
  today date;
  e     jsonb;
  c     jsonb;
  area  uuid;
  uni   uuid;
  i     int := 0;
begin
  if uid is null then raise exception 'not authenticated'; end if;
  if exists (select 1 from profiles where id = uid and onboarded_at is not null) then
    raise exception 'already onboarded';
  end if;

  update profiles set
    display_name   = nullif(trim(p->>'display_name'), ''),
    language       = coalesce(p->>'language', language),
    timezone       = coalesce(p->>'timezone', timezone),
    checkin_config = coalesce(p->'checkin_config', checkin_config)
  where id = uid;

  today := user_today(uid);

  for e in select * from jsonb_array_elements(coalesce(p->'areas', '[]')) loop
    insert into life_areas (user_id, template_key, name, icon, color, sort_order)
    values (uid, e->>'template_key', e->>'name', coalesce(e->>'icon','circle'),
            coalesce(e->>'color','#5B8DEF'), i);
    i := i + 1;
  end loop;

  for e in select * from jsonb_array_elements(coalesce(p->'goals', '[]')) loop
    select id into area from life_areas where user_id = uid and template_key = e->>'area_key';
    insert into goals (user_id, life_area_id, level, title, description, start_date, target_date,
                       status, priority, measurement_type, target_value, current_value, unit, currency)
    values (uid, area, 'vision', e->>'title', nullif(e->>'description',''), today,
            nullif(e->>'target_date','')::date, 'active', 1,
            coalesce(e->>'measurement_type','milestones')::measurement_type,
            nullif(e->>'target_value','')::numeric,
            case when e->>'measurement_type' in ('numeric','financial','percentage') then 0 end,
            nullif(e->>'unit',''), nullif(e->>'currency',''));
  end loop;

  i := 0;
  for e in select * from jsonb_array_elements(coalesce(p->'habits', '[]')) loop
    select id into area from life_areas where user_id = uid and template_key = e->>'area_key';
    insert into habits (user_id, life_area_id, template_key, name, kind, measure, unit, schedule,
                        schedule_days, weekly_target, daily_target, start_date, sort_order)
    values (uid, area, e->>'template_key', e->>'name',
            coalesce(e->>'kind','build')::habit_kind,
            coalesce(e->>'measure','boolean')::habit_measure,
            nullif(e->>'unit',''),
            coalesce(e->>'schedule','daily')::habit_schedule,
            coalesce((select array_agg(x::smallint) from jsonb_array_elements_text(e->'schedule_days') x), '{}'),
            nullif(e->>'weekly_target','')::smallint,
            nullif(e->>'daily_target','')::numeric,
            today, i);
    i := i + 1;
  end loop;

  i := 0;
  for e in select * from jsonb_array_elements(coalesce(p->'metrics', '[]')) loop
    select id into area from life_areas where user_id = uid and template_key = e->>'area_key';
    insert into metrics (user_id, life_area_id, template_key, name, unit, input_type, min_value, max_value, step, sort_order)
    values (uid, area, e->>'template_key', e->>'name', nullif(e->>'unit',''),
            coalesce(e->>'input_type','number')::metric_input,
            nullif(e->>'min_value','')::numeric, nullif(e->>'max_value','')::numeric,
            coalesce(nullif(e->>'step','')::numeric, 0.5), i);
    i := i + 1;
  end loop;

  if p->'university' is not null and jsonb_typeof(p->'university') = 'object'
     and coalesce(trim(p->'university'->>'name'), '') <> '' then
    insert into universities (user_id, name, degree, expected_graduation)
    values (uid, p->'university'->>'name', nullif(p->'university'->>'degree',''),
            nullif(p->'university'->>'expected_graduation','')::date)
    returning id into uni;
    for c in select * from jsonb_array_elements(coalesce(p->'university'->'courses', '[]')) loop
      insert into courses (user_id, university_id, name, status, is_focus)
      values (uid, uni, c->>'name',
              case when (c->>'is_focus')::boolean then 'active' else 'planned' end,
              coalesce((c->>'is_focus')::boolean, false));
    end loop;
  end if;

  if p->'business' is not null and jsonb_typeof(p->'business') = 'object'
     and coalesce(trim(p->'business'->>'name'), '') <> '' then
    insert into businesses (user_id, name, currency, status)
    values (uid, p->'business'->>'name', coalesce(nullif(p->'business'->>'currency',''), 'USD'), 'active');
  end if;

  update profiles set onboarded_at = now() where id = uid;
end $$;

revoke execute on function public.complete_onboarding(jsonb) from public, anon;
grant execute on function public.complete_onboarding(jsonb) to authenticated;
