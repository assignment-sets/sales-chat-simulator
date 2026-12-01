-- Migration: Harden billing RLS, immutable IDs, and transactional AI write RPCs
--
-- 1. #1: Enforce uniqueness of non-null organizations.dodo_customer_id
-- 2. #3: Enforce server-generated immutable public.chats.id for non-privileged callers,
--        and add service_role-only transactional AI write RPCs:
--        - public.persist_ai_reply_messages
--        - public.persist_ai_chat_evaluation
--        - public.persist_ai_chat_feedback
-- 3. #4: Restrict public.dodo_subscriptions and public.dodo_payments SELECT RLS
--        to org owners/admins, and expose minimal entitlement RPCs:
--        - public.get_org_effective_entitlement
--        - public.get_my_org_entitlements
-- 4. #5: Enforce immutability of public.organization_members.id in
--        private.prevent_org_member_identity_mutation()

begin;

-- ============================================================================
-- #1: Partial unique index on public.organizations(dodo_customer_id)
-- ============================================================================
create unique index if not exists idx_organizations_dodo_customer_id_unique
  on public.organizations (dodo_customer_id)
  where dodo_customer_id is not null;

-- ============================================================================
-- #3a: Server-owned immutable public.chats.id on INSERT and UPDATE
-- ============================================================================
create or replace function private.sanitize_chat_insert()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if coalesce((select auth.role()), '') not in ('service_role', 'supabase_admin')
     and current_user not in ('postgres', 'supabase_admin', 'service_role') then
    NEW.id := gen_random_uuid();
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

create or replace function private.prevent_chat_immutable_column_update()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  terminal_status text;
  auto_synced_outcome boolean := false;
begin
  -- First block any explicit attempt by non-privileged callers to set evaluation_outcome
  if coalesce((select auth.role()), '') not in ('service_role', 'supabase_admin')
     and current_user not in ('service_role', 'postgres', 'supabase_admin')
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

    if NEW.product_name is distinct from OLD.product_name
       or NEW.product_description is distinct from OLD.product_description then
      raise exception 'Forbidden: Concluded simulation metadata cannot be modified'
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

  if coalesce((select auth.role()), '') in ('service_role', 'supabase_admin')
     or current_user in ('service_role', 'postgres', 'supabase_admin') then
    return NEW;
  end if;

  -- Non-privileged callers cannot tamper with immutable or server-managed columns
  if NEW.id is distinct from OLD.id
     or NEW.created_at is distinct from OLD.created_at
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

revoke execute on function private.prevent_chat_immutable_column_update() from public, anon, authenticated;

-- ============================================================================
-- #3b: Transactional service_role-only AI write RPCs
-- ============================================================================
create or replace function public.persist_ai_reply_messages(
  p_chat_id uuid,
  p_expected_org_id uuid,
  p_expected_user_id uuid,
  p_messages jsonb
)
returns table(id uuid, role text, content text, created_at timestamptz)
language plpgsql
security definer
set search_path = ''
as $$
declare
  chat_row public.chats%rowtype;
begin
  perform 1 from public.organizations where id = p_expected_org_id for share;

  select *
  into chat_row
  from public.chats c
  where c.id = p_chat_id
    and c.organization_id = p_expected_org_id
    and c.user_id = p_expected_user_id
  for update;

  if not found then
    raise exception 'ChatNotFound' using errcode = 'P0002';
  end if;

  if chat_row.status = 'ARCHIVED' then
    raise exception 'SimulationArchived' using errcode = '42501';
  end if;

  if chat_row.status <> 'ACTIVE'
     or private.is_simulation_concluded(chat_row.status, chat_row.evaluation_outcome) then
    raise exception 'SimulationConcluded' using errcode = '42501';
  end if;

  perform 1 from public.organization_members om
  where om.organization_id = p_expected_org_id and om.user_id = p_expected_user_id
  for share;

  if not found then
    raise exception 'MembershipRevoked' using errcode = '42501';
  end if;

  if private.can_write_organization(p_expected_org_id, p_expected_user_id) is distinct from true then
    raise exception 'WorkspaceWriteDenied' using errcode = '42501';
  end if;

  if p_messages is null or jsonb_typeof(p_messages) <> 'array' then
    raise exception 'InvalidMessagesPayload' using errcode = '22023';
  end if;

  if jsonb_array_length(p_messages) = 0 then
    return;
  end if;

  return query
  insert into public.messages (
    chat_id,
    user_id,
    role,
    content,
    created_at,
    prompt_tokens,
    completion_tokens,
    total_tokens
  )
  select
    p_chat_id,
    p_expected_user_id,
    'assistant',
    elem->>'content',
    coalesce(nullif(elem->>'created_at', '')::timestamptz, now()),
    coalesce((elem->>'prompt_tokens')::integer, 0),
    coalesce((elem->>'completion_tokens')::integer, 0),
    coalesce((elem->>'total_tokens')::integer, 0)
  from jsonb_array_elements(p_messages) as elem
  returning
    public.messages.id,
    public.messages.role,
    public.messages.content,
    public.messages.created_at;
end;
$$;

revoke execute on function public.persist_ai_reply_messages(uuid, uuid, uuid, jsonb) from public, anon, authenticated;
grant execute on function public.persist_ai_reply_messages(uuid, uuid, uuid, jsonb) to service_role;

create or replace function public.persist_ai_chat_evaluation(
  p_chat_id uuid,
  p_expected_org_id uuid,
  p_expected_user_id uuid,
  p_score integer,
  p_evaluation_outcome text,
  p_evaluation_summary jsonb,
  p_status text default null
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform 1 from public.organizations where id = p_expected_org_id for share;

  perform 1
  from public.chats c
  where c.id = p_chat_id
    and c.organization_id = p_expected_org_id
    and c.user_id = p_expected_user_id
  for update;

  if not found then
    raise exception 'ChatNotFound' using errcode = 'P0002';
  end if;

  perform 1 from public.organization_members om
  where om.organization_id = p_expected_org_id and om.user_id = p_expected_user_id
  for share;

  if not found then
    raise exception 'MembershipRevoked' using errcode = '42501';
  end if;

  if private.can_write_organization(p_expected_org_id, p_expected_user_id) is distinct from true then
    raise exception 'WorkspaceWriteDenied' using errcode = '42501';
  end if;

  update public.chats
  set score = p_score,
      evaluation_outcome = p_evaluation_outcome,
      evaluation_summary = p_evaluation_summary,
      status = coalesce(p_status, status)
  where id = p_chat_id;

  return true;
end;
$$;

revoke execute on function public.persist_ai_chat_evaluation(uuid, uuid, uuid, integer, text, jsonb, text) from public, anon, authenticated;
grant execute on function public.persist_ai_chat_evaluation(uuid, uuid, uuid, integer, text, jsonb, text) to service_role;

create or replace function public.persist_ai_chat_feedback(
  p_chat_id uuid,
  p_expected_org_id uuid,
  p_expected_user_id uuid,
  p_ai_feedback text
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  chat_user_id uuid;
  caller_role text;
begin
  perform 1 from public.organizations where id = p_expected_org_id for share;

  select c.user_id
  into chat_user_id
  from public.chats c
  where c.id = p_chat_id
    and c.organization_id = p_expected_org_id
  for update;

  if not found then
    raise exception 'ChatNotFound' using errcode = 'P0002';
  end if;

  select om.role
  into caller_role
  from public.organization_members om
  where om.organization_id = p_expected_org_id
    and om.user_id = p_expected_user_id
  for share;

  if caller_role is null then
    raise exception 'MembershipRevoked' using errcode = '42501';
  end if;

  if private.can_write_organization(p_expected_org_id, p_expected_user_id) is distinct from true then
    raise exception 'WorkspaceWriteDenied' using errcode = '42501';
  end if;

  if chat_user_id is distinct from p_expected_user_id
     and not (
       caller_role in ('owner', 'admin')
       and private.get_effective_org_plan_tier(p_expected_org_id) in ('team', 'scale')
     ) then
    raise exception 'InsufficientPermissions' using errcode = '42501';
  end if;

  update public.chats
  set ai_feedback = p_ai_feedback
  where id = p_chat_id;

  return true;
end;
$$;

revoke execute on function public.persist_ai_chat_feedback(uuid, uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.persist_ai_chat_feedback(uuid, uuid, uuid, text) to service_role;

-- ============================================================================
-- #4: Restrict billing RLS to org owners/admins & add minimal entitlement RPCs
-- ============================================================================
drop policy if exists "Organization members can read subscriptions" on public.dodo_subscriptions;
create policy "Org owners and admins can read subscriptions"
  on public.dodo_subscriptions
  for select
  to authenticated
  using (
    private.get_user_org_role(organization_id, (select auth.uid())) in ('owner', 'admin')
  );

drop policy if exists "Organization members can read payments" on public.dodo_payments;
create policy "Org owners and admins can read payments"
  on public.dodo_payments
  for select
  to authenticated
  using (
    private.get_user_org_role(organization_id, (select auth.uid())) in ('owner', 'admin')
  );

create or replace function public.get_org_effective_entitlement(p_org_id uuid)
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if p_org_id is null or not private.is_org_member(p_org_id, (select auth.uid())) then
    return null;
  end if;

  return private.get_effective_org_plan_tier(p_org_id);
end;
$$;

revoke execute on function public.get_org_effective_entitlement(uuid) from public, anon;
grant execute on function public.get_org_effective_entitlement(uuid) to authenticated;

create or replace function public.get_my_org_entitlements()
returns table(organization_id uuid, effective_plan_tier text)
language sql
stable
security definer
set search_path = ''
as $$
  select
    om.organization_id,
    private.get_effective_org_plan_tier(om.organization_id) as effective_plan_tier
  from public.organization_members om
  where om.user_id = (select auth.uid());
$$;

revoke execute on function public.get_my_org_entitlements() from public, anon;
grant execute on function public.get_my_org_entitlements() to authenticated;

-- ============================================================================
-- #5: Immutable public.organization_members.id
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
       NEW.id is distinct from OLD.id
       or NEW.organization_id is distinct from OLD.organization_id
       or NEW.user_id is distinct from OLD.user_id
       or NEW.created_at is distinct from OLD.created_at
     ) then
    raise exception 'Forbidden: Membership identity columns (id, organization_id, user_id, created_at) are immutable'
      using errcode = '42501';
  end if;

  return NEW;
end;
$$;

revoke execute on function private.prevent_org_member_identity_mutation() from public, anon, authenticated;

commit;
