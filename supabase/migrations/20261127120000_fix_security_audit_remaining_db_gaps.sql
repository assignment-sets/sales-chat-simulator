-- Migration: Close remaining security audit DB gaps (Steps 4, 5, 10, 14, 15, 16)
--
-- 1. Gap A: Sanitize chat INSERTs in a SECURITY INVOKER trigger (trg_a_sanitize_chat_insert)
--    so non-privileged roles cannot backdate created_at or pre-populate server-managed columns,
--    and remove the dead SECURITY DEFINER current_user check from private.enforce_chat_monthly_quota().
-- 2. Gap B: Redefine private.prevent_chat_immutable_column_update() as SECURITY INVOKER so
--    current_user reflects the actual caller role instead of always evaluating to 'postgres'.
-- 3. Gap C: Restore EXECUTE grant on private.get_effective_org_plan_tier(uuid) to authenticated
--    (and service_role) so "Org members can select chats" RLS works for team/scale owners & admins.
-- 4. Gap D: Enforce effective subscription tier via private.get_effective_org_plan_tier(uuid)
--    inside private.enforce_team_seat_quota().
-- 5. Gap E: Require email_confirmed_at is not null inside public.accept_organization_invitation(text).

begin;

-- ============================================================================
-- Gap C (+ schema/helper grants for SECURITY INVOKER triggers)
-- ============================================================================
grant usage on schema private to authenticated, service_role;
grant execute on function private.get_effective_org_plan_tier(uuid) to authenticated, service_role;
grant execute on function private.is_simulation_concluded(text, text) to authenticated, service_role;

-- ============================================================================
-- Gap A: BEFORE INSERT chat sanitization (SECURITY INVOKER) & quota trigger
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

drop trigger if exists trg_a_sanitize_chat_insert on public.chats;
create trigger trg_a_sanitize_chat_insert
  before insert on public.chats
  for each row
  execute function private.sanitize_chat_insert();

create or replace function private.enforce_chat_monthly_quota()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  stored_org_tier text;
  org_tier text;
  quota_limit integer;
  used_count bigint;
  start_of_month timestamptz;
begin
  NEW.created_at := coalesce(NEW.created_at, now());
  NEW.updated_at := coalesce(NEW.updated_at, now());

  -- If chat is not assigned to an organization (legacy fallback), allow insert
  if NEW.organization_id is null then
    return NEW;
  end if;

  -- Lock organization row to serialize concurrent inserts
  select plan_tier into stored_org_tier
  from public.organizations
  where id = NEW.organization_id
  for update;

  org_tier := private.get_effective_org_plan_tier(NEW.organization_id);

  quota_limit := case org_tier
    when 'scale' then 600
    when 'team' then 200
    when 'pro' then 200
    when 'solo' then 50
    else 10 -- starter
  end;

  start_of_month := date_trunc('month', NEW.created_at at time zone 'UTC') at time zone 'UTC';

  select coalesce(
    (
      select osu.simulations_created
      from public.organization_simulation_usage osu
      where osu.organization_id = NEW.organization_id
        and osu.period_start = start_of_month
    ),
    0::bigint
  )
  into used_count;

  if used_count >= quota_limit then
    raise exception 'QuotaExceeded: Monthly simulation limit reached (%/% on % plan). Upgrade your workspace for more monthly sessions.',
      used_count, quota_limit, org_tier;
  end if;

  insert into public.organization_simulation_usage (
    organization_id,
    period_start,
    simulations_created
  )
  values (
    NEW.organization_id,
    start_of_month,
    1
  )
  on conflict (organization_id, period_start) do update
  set simulations_created = public.organization_simulation_usage.simulations_created + 1,
      updated_at = now();

  return NEW;
end;
$$;

-- ============================================================================
-- Gap B: BEFORE UPDATE chat immutability (SECURITY INVOKER)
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
-- Gap D: Enforce effective subscription tier inside team seat quota trigger
-- ============================================================================
create or replace function private.enforce_team_seat_quota()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  org_tier text;
  seat_limit integer;
  members_count integer;
  invites_count integer;
  total_seats integer;
begin
  if NEW.organization_id is null then
    return NEW;
  end if;

  -- Serialize concurrent seat additions/invitations for this organization
  -- using the same lock order as prepare_account_deletion (organizations first).
  select plan_tier into org_tier
  from public.organizations
  where id = NEW.organization_id
  for update;

  if not found then
    return NEW;
  end if;

  -- Allow ON CONFLICT updates that target an already-existing seat
  if TG_TABLE_NAME = 'organization_members' then
    if exists (
      select 1 from public.organization_members
      where organization_id = NEW.organization_id
        and user_id = NEW.user_id
    ) then
      return NEW;
    end if;
  elsif TG_TABLE_NAME = 'organization_invitations' then
    if exists (
      select 1 from public.organization_invitations
      where organization_id = NEW.organization_id
        and lower(email) = lower(NEW.email)
    ) then
      return NEW;
    end if;
  end if;

  org_tier := private.get_effective_org_plan_tier(NEW.organization_id);
  org_tier := coalesce(org_tier, 'starter');

  seat_limit := case org_tier
    when 'scale' then 50
    when 'team' then 10
    when 'pro' then 10
    else 1 -- starter, solo
  end;

  select count(*)::int into members_count
  from public.organization_members
  where organization_id = NEW.organization_id;

  select count(*)::int into invites_count
  from public.organization_invitations
  where organization_id = NEW.organization_id;

  total_seats := coalesce(members_count, 0) + coalesce(invites_count, 0);

  if total_seats >= seat_limit then
    raise exception 'QuotaExceeded: Team seat limit reached (%/% on % plan). Upgrade your workspace to invite more teammates.',
      total_seats, seat_limit, org_tier;
  end if;

  return NEW;
end;
$$;

-- ============================================================================
-- Gap E: Require verified email inside accept_organization_invitation
-- ============================================================================
create or replace function public.accept_organization_invitation(invite_token text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller_id uuid;
  caller_email text;
  caller_email_confirmed_at timestamptz;
  inv record;
  member_id uuid;
begin
  caller_id := (select auth.uid());
  if caller_id is null then
    raise exception 'Unauthorized';
  end if;

  select lower(trim(email)), email_confirmed_at
  into caller_email, caller_email_confirmed_at
  from auth.users
  where id = caller_id;

  if caller_email is null or caller_email = '' then
    raise exception 'Authenticated user has no verified email' using errcode = '42501';
  end if;

  if caller_email_confirmed_at is null then
    raise exception 'Email address must be verified before accepting an invitation' using errcode = '42501';
  end if;

  -- Consume before using the invitation. A concurrent revocation/resend must
  -- win or wait, never leave us holding a reusable snapshot of an old token.
  -- Any later exception rolls this deletion back with the membership insert.
  delete from public.organization_invitations
  where token = trim(invite_token)
  returning id, organization_id, email, role, expires_at into inv;

  if not found then
    raise exception 'Invitation not found';
  end if;

  if now() > inv.expires_at then
    raise exception 'Invitation has expired';
  end if;

  if lower(trim(inv.email)) != caller_email then
    raise exception 'This invitation was issued for %, but you are signed in as %', inv.email, caller_email;
  end if;

  insert into public.organization_members (organization_id, user_id, role)
  values (inv.organization_id, caller_id, inv.role)
  on conflict (organization_id, user_id) do nothing
  returning id into member_id;

  if member_id is null then
    raise exception 'INVITATION_ALREADY_MEMBER' using errcode = 'P0001';
  end if;

  return jsonb_build_object(
    'status', 'accepted',
    'organization_id', inv.organization_id,
    'role', inv.role
  );
end;
$$;

revoke execute on function public.accept_organization_invitation(text) from public, anon;
grant execute on function public.accept_organization_invitation(text) to authenticated;

commit;
