-- Migration: Medium-severity DB concurrency locks, plan-gated chats RLS, concluded chat metadata lock, and webhook ordering column
--
-- 1. Medium #13: Add advisory/row locks to prevent concurrency races in:
--    - private.enforce_max_owned_orgs()
--    - public.create_organization_with_owner(text, text)
--    - private.enforce_max_user_turns_per_chat()
--    - public.transfer_organization_ownership(uuid, uuid)
-- 2. Medium #14: Gate non-author admin/owner UPDATE and DELETE on public.chats to effective ('team', 'scale') plan tiers.
-- 3. Medium #15: Lock product_name and product_description on concluded chats inside private.prevent_chat_immutable_column_update().
-- 4. Medium #12: Add last_webhook_timestamp column to public.dodo_subscriptions for out-of-order webhook protection.

begin;

-- ============================================================================
-- 1. Medium #13: DB concurrency locks
-- ============================================================================

create or replace function private.enforce_max_owned_orgs()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  owned_count integer;
begin
  -- Only enforce when role is 'owner'
  if NEW.role = 'owner' then
    perform pg_advisory_xact_lock(hashtext('max_owned_orgs'), hashtext(NEW.user_id::text));

    select count(*) into owned_count
    from public.organization_members
    where user_id = NEW.user_id
      and role = 'owner'
      and id != coalesce(NEW.id, '00000000-0000-0000-0000-000000000000'::uuid);

    if owned_count >= 3 then
      raise exception 'OrganizationLimitExceeded: You can own up to 3 organizations. Contact support if you need more.';
    end if;
  end if;

  return NEW;
end;
$$;

revoke execute on function private.enforce_max_owned_orgs() from public, anon, authenticated;

create or replace function public.create_organization_with_owner(
  org_name text,
  org_slug text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller_id uuid;
  owned_count integer;
  new_org_id uuid;
  new_member_id uuid;
  org_plan_tier text;
  org_created_at timestamptz;
  org_updated_at timestamptz;
begin
  caller_id := (select auth.uid());
  if caller_id is null then
    raise exception 'Unauthorized';
  end if;

  -- Validate input
  if org_name is null or trim(org_name) = '' then
    raise exception 'Organization name is required';
  end if;
  if org_slug is null or trim(org_slug) = '' then
    raise exception 'Organization slug is required';
  end if;

  -- Serialize concurrent organization creation/ownership grants per user
  perform pg_advisory_xact_lock(hashtext('max_owned_orgs'), hashtext(caller_id::text));

  -- Check owned organizations cap
  select count(*) into owned_count
  from public.organization_members
  where user_id = caller_id
    and role = 'owner';

  if owned_count >= 3 then
    raise exception 'OrganizationLimitExceeded: You can own up to 3 organizations. Contact support if you need more.';
  end if;

  -- Create the organization with default 'starter' plan_tier
  insert into public.organizations (name, slug, created_by, plan_tier)
  values (trim(org_name), trim(org_slug), caller_id, 'starter')
  returning id, plan_tier, created_at, updated_at
  into new_org_id, org_plan_tier, org_created_at, org_updated_at;

  -- Add the caller as owner
  insert into public.organization_members (organization_id, user_id, role)
  values (new_org_id, caller_id, 'owner')
  returning id into new_member_id;

  return jsonb_build_object(
    'id', new_org_id,
    'name', trim(org_name),
    'slug', trim(org_slug),
    'plan_tier', org_plan_tier,
    'created_by', caller_id,
    'created_at', org_created_at,
    'updated_at', org_updated_at,
    'member_id', new_member_id,
    'role', 'owner'
  );
end;
$$;

revoke execute on function public.create_organization_with_owner(text, text) from public, anon;
grant execute on function public.create_organization_with_owner(text, text) to authenticated;

create or replace function private.enforce_max_user_turns_per_chat()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  user_turns integer;
begin
  -- Only cap user role messages; assistant and system messages are not constrained
  if NEW.role = 'user' then
    -- Lock parent chat row to serialize concurrent user message inserts
    perform 1 from public.chats where id = NEW.chat_id for update;

    select count(*) into user_turns
    from public.messages
    where chat_id = NEW.chat_id
      and role = 'user';

    if user_turns >= 40 then
      raise exception 'TurnLimitExceeded: Turn cap of 40 reached for this simulation. Start a new simulation to keep practicing.';
    end if;
  end if;

  return NEW;
end;
$$;

revoke execute on function private.enforce_max_user_turns_per_chat() from public, anon, authenticated;

create or replace function public.transfer_organization_ownership(
  target_org_id uuid,
  new_owner_user_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller_id uuid;
  caller_role text;
  old_owner_member_id uuid;
  new_owner_member_id uuid;
begin
  caller_id := (select auth.uid());
  if caller_id is null then
    raise exception 'Unauthorized';
  end if;

  -- Lock organization row first to serialize concurrent transfers and prevent deadlocks
  perform 1
  from public.organizations
  where id = target_org_id
  for update;

  select id, role into old_owner_member_id, caller_role
  from public.organization_members
  where organization_id = target_org_id and user_id = caller_id
  for update;

  if caller_role is distinct from 'owner' then
    raise exception 'Only the organization owner can transfer ownership';
  end if;

  if caller_id = new_owner_user_id then
    raise exception 'You are already the owner of this organization';
  end if;

  select id into new_owner_member_id
  from public.organization_members
  where organization_id = target_org_id and user_id = new_owner_user_id
  for update;

  if new_owner_member_id is null then
    raise exception 'Target user must be an active member of this organization before receiving ownership';
  end if;

  -- Step 1: Promote new owner first (satisfies remaining_owners > 0 invariant)
  update public.organization_members
  set role = 'owner'
  where id = new_owner_member_id;

  if not found then
    raise exception 'Target user must be an active member of this organization before receiving ownership';
  end if;

  -- Step 2: Demote previous owner to admin
  update public.organization_members
  set role = 'admin'
  where id = old_owner_member_id;

  -- Step 3: Reassign created_by when the transferring owner was the creator
  update public.organizations
  set created_by = new_owner_user_id
  where id = target_org_id
    and created_by = caller_id;

  return jsonb_build_object(
    'success', true,
    'organization_id', target_org_id,
    'previous_owner_id', caller_id,
    'new_owner_id', new_owner_user_id
  );
end;
$$;

revoke execute on function public.transfer_organization_ownership(uuid, uuid) from public, anon;
grant execute on function public.transfer_organization_ownership(uuid, uuid) to authenticated;

-- ============================================================================
-- 2. Medium #14: Plan-gated public.chats UPDATE / DELETE RLS
-- ============================================================================

drop policy if exists "Authors or org admins can update chats" on public.chats;
create policy "Authors or org admins can update chats"
  on public.chats for update
  to authenticated
  using (
    private.is_org_member(organization_id, (select auth.uid()))
    and (
      user_id = (select auth.uid())
      or (
        private.get_user_org_role(organization_id, (select auth.uid())) in ('owner', 'admin')
        and private.get_effective_org_plan_tier(chats.organization_id) in ('team', 'scale')
      )
    )
  )
  with check (
    private.is_org_member(organization_id, (select auth.uid()))
    and (
      user_id = (select auth.uid())
      or (
        private.get_user_org_role(organization_id, (select auth.uid())) in ('owner', 'admin')
        and private.get_effective_org_plan_tier(chats.organization_id) in ('team', 'scale')
      )
    )
  );

drop policy if exists "Authors or org admins can delete chats" on public.chats;
create policy "Authors or org admins can delete chats"
  on public.chats for delete
  to authenticated
  using (
    private.is_org_member(organization_id, (select auth.uid()))
    and (
      user_id = (select auth.uid())
      or (
        private.get_user_org_role(organization_id, (select auth.uid())) in ('owner', 'admin')
        and private.get_effective_org_plan_tier(chats.organization_id) in ('team', 'scale')
      )
    )
  );

-- ============================================================================
-- 3. Medium #15 (DB): Concluded chat metadata immutability
-- ============================================================================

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
  if current_user not in ('service_role', 'postgres', 'supabase_admin')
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

  if current_user in ('service_role', 'postgres', 'supabase_admin') then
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

revoke execute on function private.prevent_chat_immutable_column_update() from public, anon, authenticated;

-- ============================================================================
-- 4. Medium #12 (DB): Webhook ordering column on public.dodo_subscriptions
-- ============================================================================

alter table public.dodo_subscriptions
  add column if not exists last_webhook_timestamp timestamptz;

commit;
