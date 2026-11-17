begin;
-- Replace permissive policies; adding stricter policies alone would leave OR bypasses.
drop policy "Owners, admins or initial creators can insert members" on public.organization_members;
create policy "Owners, admins or initial creators can insert members"
on public.organization_members for insert to authenticated with check (
  (user_id = (select auth.uid()) and role = 'owner' and private.org_has_no_members(organization_id))
  or private.get_user_org_role(organization_id, (select auth.uid())) = 'owner'
  or (private.get_user_org_role(organization_id, (select auth.uid())) = 'admin' and role = 'member')
);
drop policy "Admins can update non-owner member roles" on public.organization_members;
create policy "Admins can update ordinary members" on public.organization_members for update to authenticated
using (private.get_user_org_role(organization_id, (select auth.uid())) = 'admin' and role = 'member')
with check (private.get_user_org_role(organization_id, (select auth.uid())) = 'admin' and role = 'member');
drop policy "Admins can remove non-owner members" on public.organization_members;
create policy "Admins can remove ordinary members" on public.organization_members for delete to authenticated
using (private.get_user_org_role(organization_id, (select auth.uid())) = 'admin' and role = 'member');

-- Keep existing invitation SELECT policy; restrict only management operations.
drop policy "Admins and owners can manage invitations" on public.organization_invitations;
create policy "Owners can manage invitations" on public.organization_invitations for all to authenticated
using (private.get_user_org_role(organization_id, (select auth.uid())) = 'owner')
with check (private.get_user_org_role(organization_id, (select auth.uid())) = 'owner');
create policy "Admins can insert member invitations" on public.organization_invitations for insert to authenticated
with check (private.get_user_org_role(organization_id, (select auth.uid())) = 'admin' and role = 'member');
create policy "Admins can update member invitations" on public.organization_invitations for update to authenticated
using (private.get_user_org_role(organization_id, (select auth.uid())) = 'admin' and role = 'member')
with check (private.get_user_org_role(organization_id, (select auth.uid())) = 'admin' and role = 'member');
create policy "Admins can remove member invitations" on public.organization_invitations for delete to authenticated
using (private.get_user_org_role(organization_id, (select auth.uid())) = 'admin' and role = 'member');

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

  select role into caller_role from public.organization_members
  where organization_id = target_org_id and user_id = caller_id for share;
  if caller_role is null or caller_role not in ('owner', 'admin') then
    raise exception 'Only owners and admins can invite members' using errcode = '42501';
  end if;

  clean_email := lower(trim(target_email));
  clean_role := case when target_role in ('owner', 'admin', 'member') then target_role else 'member' end;

  -- Security check: only owners can grant or invite the owner role
  if clean_role in ('owner', 'admin') and caller_role != 'owner' then
    raise exception 'Only organization owners can grant elevated roles' using errcode = '42501';
  end if;

  -- Lock invitations before membership writes, matching invitation consumption.
  select role into existing_role from public.organization_invitations
  where organization_id = target_org_id and email = clean_email for update;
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

  select role into caller_role from public.organization_members
  where organization_id = target_org_id and user_id = caller_id for share;
  if caller_role is null or caller_role not in ('owner', 'admin') then
    raise exception 'Only organization owners and admins can resend invitations' using errcode = '42501';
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

revoke execute on function public.resend_organization_invitation(uuid, uuid) from public, anon;
grant execute on function public.resend_organization_invitation(uuid, uuid) to authenticated;

commit;
