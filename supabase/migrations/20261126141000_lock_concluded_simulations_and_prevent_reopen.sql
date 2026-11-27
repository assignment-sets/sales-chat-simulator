-- Migration: Lock concluded simulations (WON/LOST) in RLS and triggers, while keeping archiving purely organizational

-- 1. Helper identifying terminal simulation states across status and evaluation_outcome
create or replace function private.is_simulation_concluded(
  chat_status text,
  chat_outcome text
)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select coalesce(chat_status in ('WON', 'LOST'), false)
      or coalesce(chat_outcome in ('deal_won', 'deal_lost'), false);
$$;

revoke execute on function private.is_simulation_concluded(text, text) from public, anon;
grant execute on function private.is_simulation_concluded(text, text) to authenticated;

-- 2. Enforce closed/archived chat checks directly in public.messages INSERT RLS
alter policy "Org members can insert messages"
  on public.messages
  with check (
    user_id = (select auth.uid())
    and exists (
      select 1
      from public.chats c
      where c.id = messages.chat_id
        and c.user_id = (select auth.uid())
        and private.is_org_member(c.organization_id, (select auth.uid()))
        and c.status <> 'ARCHIVED'
        and not private.is_simulation_concluded(c.status, c.evaluation_outcome)
    )
  );

-- 3. Trigger enforcing open chat state even under service_role / concurrent turn races
create or replace function private.enforce_open_chat_for_messages()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  chat_status text;
  chat_outcome text;
begin
  select c.status, c.evaluation_outcome
  into chat_status, chat_outcome
  from public.chats c
  where c.id = NEW.chat_id
  for share;

  if not found then
    raise exception 'Chat not found' using errcode = '23503';
  end if;

  if private.is_simulation_concluded(chat_status, chat_outcome) then
    raise exception 'SimulationConcluded: This simulation has already concluded and can no longer receive messages.'
      using errcode = '42501';
  end if;

  if chat_status = 'ARCHIVED' then
    raise exception 'SimulationArchived: Cannot send messages to an archived chat.'
      using errcode = '42501';
  end if;

  return NEW;
end;
$$;

drop trigger if exists trg_enforce_open_chat_for_messages on public.messages;
create trigger trg_enforce_open_chat_for_messages
  before insert on public.messages
  for each row
  execute function private.enforce_open_chat_for_messages();

-- 4. Lock terminal chat evaluations and status transitions on public.chats
--    Archive/unarchive remains organizational without reopening or mutating outcomes.
create or replace function private.prevent_chat_immutable_column_update()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  terminal_status text;
  auto_synced_outcome boolean := false;
begin
  -- First block any explicit attempt by non-privileged callers to set evaluation_outcome
  if current_user not in ('service_role', 'postgres')
     and NEW.evaluation_outcome is distinct from OLD.evaluation_outcome then
    raise exception 'Forbidden: Direct modification of immutable or server-managed chat columns is prohibited'
      using errcode = '42501';
  end if;

  -- Preserve terminal outcome when archiving a concluded chat before evaluation_outcome sync
  if OLD.status = 'WON' and NEW.status = 'ARCHIVED' and NEW.evaluation_outcome is distinct from 'deal_won' then
    NEW.evaluation_outcome := 'deal_won';
    auto_synced_outcome := true;
  elsif OLD.status = 'LOST' and NEW.status = 'ARCHIVED' and NEW.evaluation_outcome is distinct from 'deal_lost' then
    NEW.evaluation_outcome := 'deal_lost';
    auto_synced_outcome := true;
  end if;

  -- Lock concluded simulations for all callers (including service_role)
  if private.is_simulation_concluded(OLD.status, OLD.evaluation_outcome) then
    if (not auto_synced_outcome and NEW.evaluation_outcome is distinct from OLD.evaluation_outcome)
       or NEW.score is distinct from OLD.score
       or NEW.evaluation_summary is distinct from OLD.evaluation_summary then
      raise exception 'Forbidden: Concluded simulation evaluation cannot be overwritten'
        using errcode = '42501';
    end if;

    terminal_status := case
      when OLD.evaluation_outcome = 'deal_won' or OLD.status = 'WON' then 'WON'
      else 'LOST'
    end;

    if NEW.status is distinct from OLD.status
       and NEW.status not in ('ARCHIVED', terminal_status) then
      raise exception 'Forbidden: Concluded simulations cannot be reopened or change conclusion state'
        using errcode = '42501';
    end if;
  end if;

  if current_user in ('service_role', 'postgres') then
    return NEW;
  end if;

  -- Non-privileged callers cannot tamper with immutable or server-managed columns
  if NEW.created_at is distinct from OLD.created_at
     or NEW.organization_id is distinct from OLD.organization_id
     or NEW.user_id is distinct from OLD.user_id
     or NEW.tokens_used is distinct from OLD.tokens_used
     or NEW.score is distinct from OLD.score
     or (not auto_synced_outcome and NEW.evaluation_outcome is distinct from OLD.evaluation_outcome)
     or NEW.evaluation_summary is distinct from OLD.evaluation_summary
     or NEW.ai_feedback is distinct from OLD.ai_feedback then
    raise exception 'Forbidden: Direct modification of immutable or server-managed chat columns is prohibited'
      using errcode = '42501';
  end if;

  -- Non-privileged callers cannot self-award WON/LOST status except when unarchiving
  -- a chat whose evaluation_outcome already recorded that conclusion.
  if NEW.status is distinct from OLD.status and NEW.status in ('WON', 'LOST') then
    if not (
      OLD.status = 'ARCHIVED'
      and (
        (NEW.status = 'WON' and OLD.evaluation_outcome = 'deal_won')
        or (NEW.status = 'LOST' and OLD.evaluation_outcome = 'deal_lost')
      )
    ) then
      raise exception 'Forbidden: Simulation conclusion status cannot be modified directly'
        using errcode = '42501';
    end if;
  end if;

  return NEW;
end;
$$;
