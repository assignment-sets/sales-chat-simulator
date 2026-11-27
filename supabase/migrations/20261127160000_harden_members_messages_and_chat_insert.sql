-- Migration: Harden organization_members identity immutability, messages INSERT role/token sanitization, and chats INSERT status sanitization
--
-- 1. High #1: Prevent non-privileged callers from mutating organization_members identity columns
--    (organization_id, user_id, created_at) via BEFORE UPDATE trigger.
-- 2. High #2: Restrict direct authenticated INSERTs on public.messages to role = 'user' in RLS
--    and sanitize role/token/created_at fields in trg_a_sanitize_message_insert BEFORE INSERT.
-- 3. High #3: Force NEW.status := 'ACTIVE' for non-privileged INSERTs in private.sanitize_chat_insert().

begin;

-- ============================================================================
-- High #1: public.organization_members identity immutability (SECURITY INVOKER)
-- ============================================================================
create or replace function private.prevent_org_member_identity_mutation()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if current_user not in ('service_role', 'postgres', 'supabase_admin')
     and (
       NEW.organization_id is distinct from OLD.organization_id
       or NEW.user_id is distinct from OLD.user_id
       or NEW.created_at is distinct from OLD.created_at
     ) then
    raise exception 'Forbidden: Membership identity columns (organization_id, user_id, created_at) are immutable'
      using errcode = '42501';
  end if;

  return NEW;
end;
$$;

revoke execute on function private.prevent_org_member_identity_mutation() from public, anon, authenticated;

drop trigger if exists trg_prevent_org_member_identity_mutation on public.organization_members;
create trigger trg_prevent_org_member_identity_mutation
  before update on public.organization_members
  for each row
  execute function private.prevent_org_member_identity_mutation();

-- ============================================================================
-- High #2: public.messages user-only INSERT RLS & BEFORE INSERT sanitization
-- ============================================================================
alter policy "Org members can insert messages"
  on public.messages
  with check (
    user_id = (select auth.uid())
    and role = 'user'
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

create or replace function private.sanitize_message_insert()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if current_user not in ('service_role', 'postgres', 'supabase_admin') then
    if NEW.role is distinct from 'user' then
      raise exception 'Forbidden: Only user messages may be inserted directly'
        using errcode = '42501';
    end if;

    NEW.prompt_tokens := 0;
    NEW.completion_tokens := 0;
    NEW.total_tokens := 0;
    NEW.created_at := now();
  end if;

  return NEW;
end;
$$;

revoke execute on function private.sanitize_message_insert() from public, anon, authenticated;

drop trigger if exists trg_a_sanitize_message_insert on public.messages;
create trigger trg_a_sanitize_message_insert
  before insert on public.messages
  for each row
  execute function private.sanitize_message_insert();

-- ============================================================================
-- High #3: Force status = 'ACTIVE' on non-privileged public.chats INSERTs
-- ============================================================================
create or replace function private.sanitize_chat_insert()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if current_user not in ('service_role', 'postgres', 'supabase_admin') then
    NEW.created_at := now();
    NEW.updated_at := now();
    NEW.status := 'ACTIVE';
    NEW.tokens_used := 0;
    NEW.score := null;
    NEW.evaluation_outcome := null;
    NEW.evaluation_summary := null;
    NEW.ai_feedback := null;
  else
    NEW.created_at := coalesce(NEW.created_at, now());
    NEW.updated_at := coalesce(NEW.updated_at, now());
  end if;

  return NEW;
end;
$$;

revoke execute on function private.sanitize_chat_insert() from public, anon, authenticated;

commit;
