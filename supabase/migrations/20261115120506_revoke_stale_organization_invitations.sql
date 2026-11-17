-- A membership decision supersedes every previously issued invitation for that
-- user in that organization, including writes made directly through PostgREST.
begin;

-- Exclude writes during the one-time cleanup and installation of the triggers.
lock table public.organization_members, public.organization_invitations
  in share row exclusive mode;

create or replace function private.revoke_member_invitations()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if TG_OP in ('UPDATE', 'DELETE') then
    delete from public.organization_invitations i
    using auth.users u
    where u.id = OLD.user_id
      and i.organization_id = OLD.organization_id
      and lower(trim(i.email)) = lower(trim(u.email));
  end if;

  if TG_OP in ('INSERT', 'UPDATE') then
    delete from public.organization_invitations i
    using auth.users u
    where u.id = NEW.user_id
      and i.organization_id = NEW.organization_id
      and lower(trim(i.email)) = lower(trim(u.email));
  end if;

  return null; -- AFTER trigger: the membership write has already succeeded.
end;
$$;

revoke all on function private.revoke_member_invitations() from public, anon, authenticated;

create trigger revoke_stale_member_invitations
  after insert or update of role, user_id, organization_id or delete
  on public.organization_members
  for each row execute function private.revoke_member_invitations();

create or replace function public.accept_organization_invitation(invite_token text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller_id uuid;
  caller_email text;
  inv record;
  member_id uuid;
begin
  caller_id := (select auth.uid());
  if caller_id is null then
    raise exception 'Unauthorized';
  end if;

  caller_email := lower(trim(coalesce(
    auth.jwt() ->> 'email',
    (select email from auth.users where id = caller_id)
  )));

  if caller_email is null or caller_email = '' then
    raise exception 'Authenticated user has no verified email';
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

create or replace function public.claim_pending_org_invitations()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller_id uuid;
  caller_email text;
  candidate record;
  inv record;
begin
  caller_id := (select auth.uid());
  if caller_id is null then
    return;
  end if;

  caller_email := lower(trim(coalesce(
    auth.jwt() ->> 'email',
    (select email from auth.users where id = caller_id)
  )));

  if caller_email is null or caller_email = '' then
    return;
  end if;

  -- Only the DELETE result authorizes insertion, not this candidate snapshot.
  -- Keep organization ordering consistent for users claiming multiple invites.
  for candidate in
    select id from public.organization_invitations
    where lower(trim(email)) = caller_email
    order by organization_id, id
  loop
    delete from public.organization_invitations
    where id = candidate.id and lower(trim(email)) = caller_email
    returning organization_id, role into inv;

    if found then
      insert into public.organization_members (organization_id, user_id, role)
      values (inv.organization_id, caller_id, inv.role)
      on conflict (organization_id, user_id) do nothing;
    end if;
  end loop;
end;
$$;

revoke execute on function public.claim_pending_org_invitations() from public, anon;
grant execute on function public.claim_pending_org_invitations() to authenticated;

-- We have no membership history with which to distinguish legitimate pending
-- invitations from stale tokens belonging to already-removed members. Revoke
-- all pre-fix invitations; workspace owners can resend those still intended.
delete from public.organization_invitations;

commit;
