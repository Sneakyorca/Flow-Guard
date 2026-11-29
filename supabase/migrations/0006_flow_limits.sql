-- Limits the database enforces itself. The web app writes flows straight to Supabase with the
-- user's own key (RLS keeps workspaces apart), so anything only checked in the browser can be
-- bypassed. Each scheduled step is one AI call from a shared quota and one browser action on a
-- shared GitHub Actions runner, so these protect every customer from one heavy or abusive one.
--
--   * at most 25 flows per workspace (the number shown in the sidebar)
--   * 1–25 steps per flow, each at most 500 characters
--   * only the schedules the app offers: hourly, every 6 hours, daily, or none (manual)
--   * start page must be an http(s) address, at most 2,000 characters
-- Safe to re-run.

create or replace function public.fg_check_flow()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  n_steps integer;
  n_flows integer;
begin
  if jsonb_typeof(new.steps_json) <> 'array' then
    raise exception 'Steps must be a list.' using errcode = 'check_violation';
  end if;
  n_steps := jsonb_array_length(new.steps_json);
  if n_steps < 1 or n_steps > 25 then
    raise exception 'A flow can have 1 to 25 steps (this one has %).', n_steps using errcode = 'check_violation';
  end if;
  if exists (
    select 1 from jsonb_array_elements(new.steps_json) s
    where length(coalesce(s->>'instruction', '')) = 0 or length(s->>'instruction') > 500
  ) then
    raise exception 'Each step needs some text, and at most 500 characters.' using errcode = 'check_violation';
  end if;
  if new.schedule_cron is not null and new.schedule_cron not in ('0 * * * *', '0 */6 * * *', '0 6 * * *') then
    raise exception 'Choose hourly, every 6 hours or daily.' using errcode = 'check_violation';
  end if;
  if new.start_url !~* '^https?://[^\s/]+' or length(new.start_url) > 2000 then
    raise exception 'The start page must be a web address starting with http:// or https://.' using errcode = 'check_violation';
  end if;
  if length(new.name) > 120 then
    raise exception 'Flow names can be at most 120 characters.' using errcode = 'check_violation';
  end if;

  if tg_op = 'INSERT' or new.workspace_id is distinct from old.workspace_id then
    select count(*) into n_flows from public.flows where workspace_id = new.workspace_id;
    if n_flows >= 25 then
      raise exception 'This workspace already has 25 flows, the most during the beta. Delete one to add another.' using errcode = 'check_violation';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists fg_check_flow on public.flows;
create trigger fg_check_flow
  before insert or update on public.flows
  for each row execute function public.fg_check_flow();

revoke execute on function public.fg_check_flow() from public, anon, authenticated;
