-- Migration: Tighten SELECT RLS on organization_invitations and organizations,
-- reassign created_by on ownership transfer, and add get_org_seat_count RPC.
--
-- Fixes Step 21:
-- 1. Restricts SELECT on public.organization_invitations to organization owners
--    and admins so regular members cannot read pending invite emails/tokens.
-- 2. Restricts SELECT on public.organizations to current organization members
--    (removing the created_by = auth.uid() bypass).
-- 3. Updates public.transfer_organization_ownership to also reassign
--    organizations.created_by to the new owner.
-- 4. Adds public.get_org_seat_count(target_org_id uuid) so any active org
--    member can read the aggregate seat count without querying invitation rows.

begin;

-- 1. Tighten public.organization_invitations SELECT RLS
drop policy if exists "Members can view invitations" on public.organization_invitations;
drop policy if exists "Owners and admins can view invitations" on public.organization_invitations;

create policy "Owners and admins can view invitations"
  on public.organization_invitations for select
  to authenticated
  using (
    private.get_user_org_role(organization_id, (select auth.uid())) in ('owner', 'admin')
  );

-- 2. Tighten public.organizations SELECT RLS
drop policy if exists "Members or creators can view their organizations" on public.organizations;
drop policy if exists "Members can view their organizations" on public.organizations;

create policy "Members can view their organizations"
  on public.organizations for select
  to authenticated
  using (
    private.is_org_member(id, (select auth.uid()))
  );

-- 3. Update public.transfer_organization_ownership to also reassign created_by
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

  select id, role into old_owner_member_id, caller_role
  from public.organization_members
  where organization_id = target_org_id and user_id = caller_id;

  if caller_role is distinct from 'owner' then
    raise exception 'Only the organization owner can transfer ownership';
  end if;

  if caller_id = new_owner_user_id then
    raise exception 'You are already the owner of this organization';
  end if;

  select id into new_owner_member_id
  from public.organization_members
  where organization_id = target_org_id and user_id = new_owner_user_id;

  if new_owner_member_id is null then
    raise exception 'Target user must be an active member of this organization before receiving ownership';
  end if;

  -- Step 1: Promote new owner first (satisfies remaining_owners > 0 invariant)
  update public.organization_members
  set role = 'owner'
  where id = new_owner_member_id;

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

-- 4. Add public.get_org_seat_count for member-scoped aggregate seat counting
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
  if caller_id is null then
    raise exception 'Unauthorized' using errcode = '42501';
  end if;
  if not private.is_org_member(target_org_id, caller_id) then
    raise exception 'Forbidden' using errcode = '42501';
  end if;

  return (
    (select count(*)::bigint from public.organization_members where organization_id = target_org_id)
    + (select count(*)::bigint from public.organization_invitations where organization_id = target_org_id)
  );
end;
$$;

revoke execute on function public.get_org_seat_count(uuid) from public, anon;
grant execute on function public.get_org_seat_count(uuid) to authenticated;

commit;
