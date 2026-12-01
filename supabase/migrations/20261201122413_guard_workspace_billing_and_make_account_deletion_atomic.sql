begin;

-- A hosted checkout can create a subscription before its first webhook reaches us.
create table private.workspace_checkout_reservations (
  organization_id uuid primary key references public.organizations(id) on delete cascade,
  expires_at timestamptz not null
);

alter table private.workspace_checkout_reservations enable row level security;
revoke all on private.workspace_checkout_reservations from public, anon, authenticated;

create function public.reserve_workspace_checkout(target_org_id uuid, target_user_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller_role text;
begin
  perform 1 from public.organizations where id = target_org_id for update;
  if not found then
    raise exception 'Workspace checkout is unavailable' using errcode = '42501';
  end if;

  select role into caller_role from public.organization_members
  where organization_id = target_org_id and user_id = target_user_id
  for share;
  if coalesce(caller_role, '') not in ('owner', 'admin')
     or not private.can_write_organization(target_org_id, target_user_id) then
    raise exception 'Workspace checkout is unavailable' using errcode = '42501';
  end if;

  -- The provider's standard checkout expires after 24 hours. Allow for delivery delay.
  insert into private.workspace_checkout_reservations as reservation (organization_id, expires_at)
  values (target_org_id, clock_timestamp() + interval '25 hours')
  on conflict (organization_id) do update
  set expires_at = greatest(reservation.expires_at, excluded.expires_at);
end;
$$;

revoke execute on function public.reserve_workspace_checkout(uuid, uuid) from public, anon, authenticated;
grant execute on function public.reserve_workspace_checkout(uuid, uuid) to service_role;

create function private.workspace_requires_billing_resolution(target_org_id uuid)
returns boolean
language sql
stable
set search_path = ''
as $$
  select exists (
    select 1 from private.workspace_checkout_reservations
    where organization_id = target_org_id and expires_at > now()
  ) or exists (
    select 1 from public.dodo_subscriptions
    where organization_id = target_org_id
      and (
        status not in ('cancelled', 'expired', 'failed')
        or (status = 'cancelled' and cancel_at_period_end
            and (current_period_end is null or current_period_end > now()))
      )
  ) or exists (
    select 1 from public.organizations o
    where o.id = target_org_id and o.dodo_subscription_id is not null
      and not exists (
        select 1 from public.dodo_subscriptions s
        where s.id = o.dodo_subscription_id and s.organization_id = o.id
      )
  );
$$;

revoke execute on function private.workspace_requires_billing_resolution(uuid) from public, anon, authenticated;

create function private.prevent_workspace_delete_with_unresolved_billing()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if private.workspace_requires_billing_resolution(OLD.id) then
    raise exception 'WorkspaceBillingConflict:%', OLD.name using errcode = 'P0001';
  end if;

  return OLD;
end;
$$;

revoke execute on function private.prevent_workspace_delete_with_unresolved_billing() from public, anon, authenticated;

create trigger trg_prevent_workspace_delete_with_unresolved_billing
  before delete on public.organizations
  for each row execute function private.prevent_workspace_delete_with_unresolved_billing();

create function private.account_deletion_workspaces(target_user_id uuid, lock_workspaces boolean)
returns table (all_org_ids uuid[], sole_org_ids uuid[])
language plpgsql
security definer
set search_path = ''
as $$
declare
  org record;
  member_count integer;
  owner_count integer;
  is_member boolean;
  is_owner boolean;
begin
  all_org_ids := '{}';
  sole_org_ids := '{}';

  for org in
    select o.id, o.name
    from public.organizations o
    join public.organization_members m on m.organization_id = o.id
    where m.user_id = target_user_id
    order by o.id
  loop
    -- The Auth deletion transaction takes the same parent lock as seat operations.
    if lock_workspaces then
      select name into org.name from public.organizations where id = org.id for update;
      if not found then
        continue;
      end if;
    end if;

    select
      count(*)::integer,
      count(*) filter (where m.role = 'owner')::integer,
      coalesce(bool_or(m.user_id = target_user_id), false),
      coalesce(bool_or(m.user_id = target_user_id and m.role = 'owner'), false)
    into member_count, owner_count, is_member, is_owner
    from public.organization_members m
    where m.organization_id = org.id;

    if not is_member then
      continue;
    end if;
    all_org_ids := array_append(all_org_ids, org.id);

    if is_owner and member_count > 1 and owner_count <= 1 then
      raise exception 'SOLE_OWNER_CONFLICT:%', org.name using errcode = 'P0001';
    end if;

    if member_count = 1 then
      if private.workspace_requires_billing_resolution(org.id) then
        raise exception 'WorkspaceBillingConflict:%', org.name using errcode = 'P0001';
      end if;
      sole_org_ids := array_append(sole_org_ids, org.id);
    end if;
  end loop;

  return next;
end;
$$;

revoke execute on function private.account_deletion_workspaces(uuid, boolean) from public, anon, authenticated;

create function public.preview_account_deletion(target_user_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  workspace_ids record;
  user_chats jsonb;
begin
  if target_user_id is null then
    raise exception 'target_user_id is required';
  end if;

  select * into workspace_ids from private.account_deletion_workspaces(target_user_id, false);
  select coalesce(
    jsonb_agg(jsonb_build_object('id', c.id, 'organization_id', c.organization_id)),
    '[]'::jsonb
  ) into user_chats
  from public.chats c
  where c.user_id = target_user_id;

  return jsonb_build_object(
    'all_org_ids', to_jsonb(workspace_ids.all_org_ids),
    'sole_org_ids', to_jsonb(workspace_ids.sole_org_ids),
    'user_chats', user_chats
  );
end;
$$;

revoke execute on function public.preview_account_deletion(uuid) from public, anon, authenticated;
grant execute on function public.preview_account_deletion(uuid) to service_role;

-- Existing app releases can still call this RPC, with all destructive work deferred to Auth.
create or replace function public.prepare_account_deletion(target_user_id uuid, target_email text default null)
returns jsonb
language sql
security definer
set search_path = ''
as $$
  select public.preview_account_deletion(target_user_id);
$$;

revoke execute on function public.prepare_account_deletion(uuid, text) from public, anon, authenticated;
grant execute on function public.prepare_account_deletion(uuid, text) to service_role;

create function private.cleanup_workspaces_before_auth_user_deletion()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  workspace_ids record;
begin
  select * into workspace_ids from private.account_deletion_workspaces(OLD.id, true);

  delete from public.organizations where id = any(workspace_ids.sole_org_ids);
  delete from public.organization_invitations
  where lower(trim(email)) = lower(trim(OLD.email));

  return OLD;
end;
$$;

revoke execute on function private.cleanup_workspaces_before_auth_user_deletion() from public, anon, authenticated;

create trigger trg_cleanup_workspaces_before_auth_user_deletion
  before delete on auth.users
  for each row execute function private.cleanup_workspaces_before_auth_user_deletion();

commit;
