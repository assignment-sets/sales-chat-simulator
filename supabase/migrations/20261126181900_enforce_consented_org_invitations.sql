-- Migration: Enforce consent-based organization invitations and lock down direct membership writes
--
-- Fixes Step 20:
-- 1. Removes direct PostgREST INSERT policy on public.organization_members.
--    All legitimate membership inserts must flow through SECURITY DEFINER RPCs
--    (create_organization_with_owner, accept_organization_invitation).
-- 2. Restricts the owner UPDATE RLS policy on public.organization_members to
--    non-owner roles ('admin', 'member'), so ownership changes must go through
--    public.transfer_organization_ownership.
-- 3. Updates public.invite_or_add_org_member to:
--    - Reject 'owner' role unconditionally.
--    - Always create a 7-day pending invitation in public.organization_invitations
--      (even when the email belongs to an existing registered user), eliminating
--      unconsented enrollment, MAX_OWNED_ORGS_PER_USER quota DoS, and user UUID leaks.
--    - Reject emails that are already active members of the target organization.

begin;

-- 1. Block all direct PostgREST INSERTs into public.organization_members
drop policy if exists "Owners, admins or initial creators can insert members" on public.organization_members;

-- 2. Block direct PostgREST promotion to or demotion from 'owner' on public.organization_members
drop policy if exists "Owners can update any member role" on public.organization_members;
create policy "Owners can update any member role"
  on public.organization_members for update
  to authenticated
  using (
    private.get_user_org_role(organization_id, (select auth.uid())) = 'owner'
    and role in ('admin', 'member')
  )
  with check (
    private.get_user_org_role(organization_id, (select auth.uid())) = 'owner'
    and role in ('admin', 'member')
  );

-- 3. Harden public.invite_or_add_org_member to always use tokenized pending invitations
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

  -- Lock parent organization first to serialize concurrent invites and match
  -- the global lock hierarchy (organizations -> organization_invitations -> organization_members).
  perform 1 from public.organizations where id = target_org_id for update;

  select role into caller_role from public.organization_members
  where organization_id = target_org_id and user_id = caller_id for share;
  if caller_role is null or caller_role not in ('owner', 'admin') then
    raise exception 'Only owners and admins can invite members' using errcode = '42501';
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

revoke execute on function public.invite_or_add_org_member(uuid, text, text) from public, anon;
grant execute on function public.invite_or_add_org_member(uuid, text, text) to authenticated;

commit;
