-- Migration: Harden database security audit findings
--
-- 1. Enforce text length & non-empty CHECK constraints on public.chats and
--    public.messages so direct PostgREST writes cannot store oversized text.
-- 2. Restrict SELECT on public.organizations to non-billing columns for
--    `authenticated` (hiding dodo_customer_id and dodo_subscription_id).
-- 3. Redact recipient email from mismatch errors in
--    public.accept_organization_invitation.
-- 4. Pre-check caller ownership (lock-free) before acquiring FOR UPDATE locks
--    in public.transfer_organization_ownership, and re-verify after locking.
-- 5. Revoke broad default privileges for `postgres` in `public` so future
--    migrations must explicitly grant access.

begin;

-- ============================================================================
-- 1. Text length constraints on public.chats and public.messages
-- ============================================================================
alter table public.chats
  drop constraint if exists chats_product_name_length_check,
  add constraint chats_product_name_length_check
    check (char_length(btrim(product_name)) between 1 and 120);

alter table public.chats
  drop constraint if exists chats_product_description_length_check,
  add constraint chats_product_description_length_check
    check (char_length(product_description) <= 2000);

alter table public.messages
  drop constraint if exists messages_content_length_check,
  add constraint messages_content_length_check
    check (
      char_length(btrim(content)) > 0
      and (
        (role = 'user' and char_length(content) <= 2000)
        or (role in ('assistant', 'system') and char_length(content) <= 10000)
      )
    );

-- ============================================================================
-- 2. Column-level SELECT restriction on public.organizations
-- ============================================================================
revoke select on public.organizations from public, anon, authenticated;
grant select (
  id,
  name,
  slug,
  created_at,
  updated_at,
  created_by,
  plan_tier
) on public.organizations to authenticated;

-- ============================================================================
-- 3. Redact recipient email in public.accept_organization_invitation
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
    raise exception 'This invitation was issued for a different email address' using errcode = '42501';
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

revoke execute on function public.accept_organization_invitation(text) from public, anon;
grant execute on function public.accept_organization_invitation(text) to authenticated;

-- ============================================================================
-- 4. Pre-check caller ownership before locking in transfer_organization_ownership
-- ============================================================================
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

  -- Lock-free ownership pre-check so non-owners cannot acquire FOR UPDATE locks
  -- on arbitrary workspaces.
  if private.get_user_org_role(target_org_id, caller_id) is distinct from 'owner' then
    raise exception 'Only the organization owner can transfer ownership' using errcode = '42501';
  end if;

  if caller_id = new_owner_user_id then
    raise exception 'You are already the owner of this organization';
  end if;

  -- Lock organization row first to serialize concurrent transfers and prevent deadlocks
  perform 1
  from public.organizations
  where id = target_org_id
  for update;

  if not found then
    raise exception 'Only the organization owner can transfer ownership' using errcode = '42501';
  end if;

  -- Re-verify ownership after acquiring locks to prevent TOCTOU races
  select id, role into old_owner_member_id, caller_role
  from public.organization_members
  where organization_id = target_org_id and user_id = caller_id
  for update;

  if caller_role is distinct from 'owner' then
    raise exception 'Only the organization owner can transfer ownership' using errcode = '42501';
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
-- 5. Revoke broad default privileges for `postgres` in `public`
-- ============================================================================
alter default privileges for role postgres in schema public revoke all on tables from public, anon, authenticated;
alter default privileges for role postgres in schema public revoke all on sequences from public, anon, authenticated;
alter default privileges for role postgres in schema public revoke all on functions from public, anon, authenticated;

commit;
