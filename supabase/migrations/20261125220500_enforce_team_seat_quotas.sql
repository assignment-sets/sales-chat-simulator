-- Migration: Enforce team_seats quota atomically in Postgres
--
-- Previously, team_seats was checked only in Next.js (`checkQuota`) via two
-- unlocked COUNT queries, leaving `public.invite_or_add_org_member` and direct
-- PostgREST INSERTs on `public.organization_members` / `public.organization_invitations`
-- without any database-level seat quota enforcement.

-- 1. Trigger function to enforce plan_tier team_seats on new members/invitations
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

drop trigger if exists trg_enforce_member_seat_quota on public.organization_members;
create trigger trg_enforce_member_seat_quota
  before insert on public.organization_members
  for each row
  execute function private.enforce_team_seat_quota();

drop trigger if exists trg_enforce_invitation_seat_quota on public.organization_invitations;
create trigger trg_enforce_invitation_seat_quota
  before insert on public.organization_invitations
  for each row
  execute function private.enforce_team_seat_quota();

-- 2. Update public.invite_or_add_org_member to lock the organization row first
--    and clean up any matching pending invitation before adding a registered user.
create or replace function public.invite_or_add_org_member(target_org_id uuid, target_email text, target_role text default 'member')
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller_id uuid;
  caller_role text;
  matched_user_id uuid;
  clean_email text;
  clean_role text;
  inv_token text;
  inv_expires timestamptz;
  existing_role text;
begin
  caller_id := (select auth.uid());
  if caller_id is null then
    raise exception 'Unauthorized';
  end if;

  -- Lock parent organization first to serialize concurrent invites/adds and match
  -- the global lock hierarchy (organizations -> organization_invitations -> organization_members).
  perform 1 from public.organizations where id = target_org_id for update;

  select role into caller_role from public.organization_members
  where organization_id = target_org_id and user_id = caller_id for share;
  if caller_role is null or caller_role not in ('owner', 'admin') then
    raise exception 'Only owners and admins can invite members' using errcode = '42501';
  end if;

  clean_email := lower(trim(target_email));
  clean_role := case when target_role in ('owner', 'admin', 'member') then target_role else 'member' end;

  -- Security check: only owners can grant or invite the owner/admin role
  if clean_role in ('owner', 'admin') and caller_role != 'owner' then
    raise exception 'Only organization owners can grant elevated roles' using errcode = '42501';
  end if;

  -- Lock invitations before membership writes, matching invitation consumption.
  select role into existing_role from public.organization_invitations
  where organization_id = target_org_id and lower(email) = clean_email for update;
  if caller_role = 'admin' and existing_role = 'admin' then
    raise exception 'Only organization owners can manage admin invitations' using errcode = '42501';
  end if;

  -- Look up existing registered user
  select id into matched_user_id from auth.users where lower(email) = clean_email limit 1;

  if matched_user_id is not null then
    select role into existing_role from public.organization_members
    where organization_id = target_org_id and user_id = matched_user_id for update;
    if caller_role = 'admin' and existing_role in ('owner', 'admin') then
      raise exception 'Only organization owners can manage elevated members' using errcode = '42501';
    end if;

    -- Remove any pending invitation for this email before inserting so the
    -- seat is not double-counted by trg_enforce_member_seat_quota.
    delete from public.organization_invitations
    where organization_id = target_org_id and lower(email) = clean_email;

    insert into public.organization_members (organization_id, user_id, role)
    values (target_org_id, matched_user_id, clean_role)
    on conflict (organization_id, user_id) do update set role = clean_role
    where caller_role = 'owner' or organization_members.role = 'member';
    if not found then
      raise exception 'Only organization owners can manage elevated members' using errcode = '42501';
    end if;

    return jsonb_build_object(
      'status', 'added',
      'user_id', matched_user_id,
      'email', clean_email,
      'role', clean_role
    );
  else
    -- Unregistered invitations only allow 'admin' or 'member' per check constraint
    if clean_role = 'owner' then
      raise exception 'Unregistered users cannot be invited directly as owners';
    end if;

    inv_token := replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '');
    inv_expires := now() + interval '7 days';

    insert into public.organization_invitations (organization_id, email, role, invited_by, token, expires_at)
    values (target_org_id, clean_email, clean_role, caller_id, inv_token, inv_expires)
    on conflict (organization_id, email) do update set
      role = clean_role,
      token = inv_token,
      expires_at = inv_expires,
      invited_by = caller_id
    where caller_role = 'owner' or organization_invitations.role = 'member'
    returning token, expires_at into inv_token, inv_expires;
    if not found then
      raise exception 'Only organization owners can manage admin invitations' using errcode = '42501';
    end if;

    return jsonb_build_object(
      'status', 'invited',
      'email', clean_email,
      'role', clean_role,
      'token', inv_token,
      'expires_at', inv_expires
    );
  end if;
end;
$$;

revoke execute on function public.invite_or_add_org_member(uuid, text, text) from public, anon;
grant execute on function public.invite_or_add_org_member(uuid, text, text) to authenticated;
