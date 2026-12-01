begin;

-- One aggregate for reservation checks and member-visible workspace seat usage.
create function private.count_organization_seats(target_org_id uuid)
returns bigint
language sql
stable
set search_path = ''
as $$
  select
    (select count(*) from public.organization_members where organization_id = target_org_id)
    + (select count(*) from public.organization_invitations
       where organization_id = target_org_id and expires_at > now());
$$;

revoke execute on function private.count_organization_seats(uuid) from public, anon, authenticated;

create or replace function public.get_org_seat_count(target_org_id uuid)
returns bigint
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  caller_id uuid := (select auth.uid());
begin
  if caller_id is null or not private.is_org_member(target_org_id, caller_id) then
    raise exception 'Forbidden' using errcode = '42501';
  end if;

  return private.count_organization_seats(target_org_id);
end;
$$;

create or replace function private.enforce_team_seat_quota()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  org_tier text;
  seat_limit integer;
  total_seats bigint;
begin
  -- Expired invitations reserve no seats, and refreshing a live one adds none.
  if TG_TABLE_NAME = 'organization_invitations' then
    if NEW.expires_at <= now() then
      return NEW;
    end if;
    if TG_OP = 'UPDATE' then
      if OLD.organization_id = NEW.organization_id and OLD.expires_at > now() then
        return NEW;
      end if;
    end if;
  end if;

  perform 1 from public.organizations where id = NEW.organization_id for update;
  if not found then
    return NEW;
  end if;

  if TG_TABLE_NAME = 'organization_members' then
    if exists (
      select 1 from public.organization_members
      where organization_id = NEW.organization_id and user_id = NEW.user_id
    ) then
      return NEW;
    end if;
  elsif TG_OP = 'INSERT' then
    -- An upsert can replace the same live reservation even at capacity.
    if exists (
      select 1 from public.organization_invitations
      where organization_id = NEW.organization_id and email = NEW.email
        and expires_at > now()
    ) then
      return NEW;
    end if;
  end if;

  org_tier := coalesce(private.get_effective_org_plan_tier(NEW.organization_id), 'starter');
  seat_limit := case org_tier
    when 'scale' then 50
    when 'team' then 10
    when 'pro' then 10
    else 1
  end;
  total_seats := private.count_organization_seats(NEW.organization_id);

  if total_seats >= seat_limit then
    raise exception 'QuotaExceeded: Team seat limit reached (%/% on % plan). Upgrade your workspace to invite more teammates.',
      total_seats, seat_limit, org_tier;
  end if;

  return NEW;
end;
$$;

drop trigger trg_enforce_invitation_seat_quota on public.organization_invitations;
create trigger trg_enforce_invitation_seat_quota
  before insert or update of expires_at, organization_id on public.organization_invitations
  for each row
  execute function private.enforce_team_seat_quota();

create or replace function public.invite_or_add_org_member(
  target_org_id uuid,
  target_email text,
  target_role text default 'member'
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller_id uuid;
  caller_role text;
  clean_email text;
  requested_role text;
  clean_role text;
  inv_token text;
  inv_expires timestamptz;
  existing_role text;
begin
  caller_id := (select auth.uid());
  if caller_id is null then
    raise exception 'Unauthorized';
  end if;

  if coalesce(private.get_user_org_role(target_org_id, caller_id), '') not in ('owner', 'admin') then
    raise exception 'Only organization owners and admins can manage invitations' using errcode = '42501';
  end if;

  -- Lock the organization before taking any invite or membership row locks.
  perform 1 from public.organizations where id = target_org_id for update;

  select role into caller_role from public.organization_members
  where organization_id = target_org_id and user_id = caller_id for share;
  if caller_role is null or caller_role not in ('owner', 'admin') then
    raise exception 'Only owners and admins can invite members' using errcode = '42501';
  end if;

  if not private.can_write_organization(target_org_id, caller_id) then
    raise exception 'Workspace access is read-only on the current plan' using errcode = '42501';
  end if;

  clean_email := lower(trim(coalesce(target_email, '')));
  if clean_email = '' or position('@' in clean_email) = 0 then
    raise exception 'A valid email address is required' using errcode = '22023';
  end if;

  requested_role := lower(trim(coalesce(target_role, 'member')));

  -- Ownership cannot be granted via invitation; transfer ownership to an existing member instead.
  if requested_role = 'owner' then
    raise exception 'Ownership cannot be granted via invitation; transfer ownership to an existing member instead' using errcode = '42501';
  end if;

  clean_role := case when requested_role = 'admin' then 'admin' else 'member' end;

  -- Only organization owners can invite admins.
  if clean_role = 'admin' and caller_role != 'owner' then
    raise exception 'Only organization owners can grant elevated roles' using errcode = '42501';
  end if;

  -- Lock any existing pending invitation for this email in the target organization.
  select role into existing_role from public.organization_invitations
  where organization_id = target_org_id and lower(email) = clean_email for update;
  if caller_role = 'admin' and existing_role = 'admin' then
    raise exception 'Only organization owners can manage admin invitations' using errcode = '42501';
  end if;

  -- Reject if this email already belongs to an active member of THIS organization
  -- (scoped strictly to target_org_id so no information is leaked about non-members).
  if exists (
    select 1
    from public.organization_members om
    join auth.users u on u.id = om.user_id
    where om.organization_id = target_org_id
      and lower(u.email) = clean_email
  ) then
    raise exception 'AlreadyMember: This user is already a member of this organization' using errcode = '23505';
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
end;
$$;

create or replace function public.resend_organization_invitation(
  target_org_id uuid,
  target_invite_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller_id uuid;
  caller_role text;
  new_token text;
  new_expires timestamptz;
  target_row record;
begin
  caller_id := (select auth.uid());
  if caller_id is null then
    raise exception 'Unauthorized';
  end if;

  if coalesce(private.get_user_org_role(target_org_id, caller_id), '') not in ('owner', 'admin') then
    raise exception 'Only organization owners and admins can manage invitations' using errcode = '42501';
  end if;

  perform 1 from public.organizations where id = target_org_id for update;

  select role into caller_role from public.organization_members
  where organization_id = target_org_id and user_id = caller_id for share;
  if caller_role is null or caller_role not in ('owner', 'admin') then
    raise exception 'Only organization owners and admins can resend invitations' using errcode = '42501';
  end if;

  if not private.can_write_organization(target_org_id, caller_id) then
    raise exception 'Workspace access is read-only on the current plan' using errcode = '42501';
  end if;

  select * into target_row
  from public.organization_invitations
  where id = target_invite_id and organization_id = target_org_id for update;

  if target_row.id is null then
    raise exception 'Invitation not found';
  end if;

  if caller_role = 'admin' and target_row.role != 'member' then
    raise exception 'Only organization owners can manage admin invitations' using errcode = '42501';
  end if;

  new_token := replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '');
  new_expires := now() + interval '7 days';

  update public.organization_invitations
  set token = new_token,
      expires_at = new_expires,
      invited_by = caller_id
  where id = target_row.id
  returning id, email, role, token, expires_at into target_row;

  return jsonb_build_object(
    'id', target_row.id,
    'email', target_row.email,
    'role', target_row.role,
    'token', target_row.token,
    'expires_at', target_row.expires_at
  );
end;
$$;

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

  -- Inspect without locking so an invalid recipient cannot lock another workspace.
  select id, organization_id, email, expires_at into inv
  from public.organization_invitations
  where token = trim(invite_token);

  if not found then
    raise exception 'Invitation not found';
  end if;

  if inv.expires_at <= clock_timestamp() then
    raise exception 'Invitation has expired';
  end if;

  if lower(trim(inv.email)) is distinct from caller_email then
    raise exception 'This invitation was issued for %, but you are signed in as %', inv.email, caller_email;
  end if;

  -- Serialize with invite rotation, quota changes, and workspace deletion.
  perform 1 from public.organizations where id = inv.organization_id for update;
  if not found then
    raise exception 'Invitation not found';
  end if;

  -- Avoid taking an invite lock ahead of a membership removal that revokes it.
  perform 1 from public.organization_members
  where organization_id = inv.organization_id and user_id = caller_id
  for share;
  if found then
    raise exception 'INVITATION_ALREADY_MEMBER' using errcode = 'P0001';
  end if;

  -- Use only the row that still has the same token after acquiring the parent lock.
  -- Any later exception rolls back consumption with the membership insert.
  delete from public.organization_invitations
  where id = inv.id and organization_id = inv.organization_id
    and token = trim(invite_token) and lower(trim(email)) = caller_email
  returning id, organization_id, email, role, expires_at into inv;

  if not found then
    raise exception 'Invitation not found';
  end if;

  if inv.expires_at <= clock_timestamp() then
    raise exception 'Invitation has expired';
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

commit;
