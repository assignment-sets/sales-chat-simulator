begin;

-- Creation events survive workspace deletion. Retain at most one day of
-- events for each user when they create a workspace.
create table private.organization_creation_events (
  user_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null
);

create index organization_creation_events_user_time
  on private.organization_creation_events (user_id, created_at);

alter table private.organization_creation_events enable row level security;
revoke all on private.organization_creation_events from public, anon, authenticated;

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
  caller_id uuid := (select auth.uid());
  creation_time timestamptz;
  recent_count integer;
  daily_count integer;
  owned_count integer;
  new_org record;
  new_member_id uuid;
begin
  if caller_id is null then
    raise exception 'Unauthorized' using errcode = '42501';
  end if;

  if org_name is null or char_length(trim(org_name)) not between 2 and 50 then
    raise exception 'Organization name must be between 2 and 50 characters' using errcode = '22023';
  end if;

  if org_slug is null or trim(org_slug) = '' then
    raise exception 'Organization slug is required' using errcode = '22023';
  end if;

  perform pg_advisory_xact_lock(hashtext('max_owned_orgs'), hashtext(caller_id::text));

  select count(*) into owned_count
  from public.organization_members
  where user_id = caller_id and role = 'owner';

  if owned_count >= 3 then
    raise exception 'OrganizationLimitExceeded: You can own up to 3 organizations. Contact support if you need more.';
  end if;

  creation_time := clock_timestamp();
  delete from private.organization_creation_events
  where user_id = caller_id and created_at <= creation_time - interval '1 day';

  select count(*) filter (where created_at > creation_time - interval '1 hour'), count(*)
  into recent_count, daily_count
  from private.organization_creation_events
  where user_id = caller_id;

  if recent_count >= 2 or daily_count >= 10 then
    raise exception 'OrganizationCreationRateLimit: Workspace creation limit reached.'
      using errcode = 'P0001';
  end if;

  insert into public.organizations (name, slug, created_by, plan_tier)
  values (trim(org_name), trim(org_slug), caller_id, 'starter')
  returning * into new_org;

  insert into public.organization_members (organization_id, user_id, role)
  values (new_org.id, caller_id, 'owner')
  returning id into new_member_id;

  insert into private.organization_creation_events (user_id, created_at)
  values (caller_id, creation_time);

  return jsonb_build_object(
    'id', new_org.id,
    'name', new_org.name,
    'slug', new_org.slug,
    'plan_tier', new_org.plan_tier,
    'created_by', new_org.created_by,
    'created_at', new_org.created_at,
    'updated_at', new_org.updated_at,
    'member_id', new_member_id,
    'role', 'owner'
  );
end;
$$;

revoke execute on function public.create_organization_with_owner(text, text) from public, anon;
grant execute on function public.create_organization_with_owner(text, text) to authenticated;

create function public.ensure_default_organization(org_name text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller_id uuid := (select auth.uid());
begin
  if caller_id is null then
    raise exception 'Unauthorized' using errcode = '42501';
  end if;

  perform pg_advisory_xact_lock(hashtext('max_owned_orgs'), hashtext(caller_id::text));

  if exists (select 1 from public.organization_members where user_id = caller_id) then
    return false;
  end if;

  perform public.create_organization_with_owner(org_name, 'workspace-' || gen_random_uuid()::text);
  return true;
end;
$$;

revoke execute on function public.ensure_default_organization(text) from public, anon;
grant execute on function public.ensure_default_organization(text) to authenticated;

create function private.prevent_last_organization_deletion()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  caller_id uuid := (select auth.uid());
begin
  -- The account cleanup path handles the caller's full organization set.
  if current_user in ('postgres', 'supabase_admin', 'service_role') then
    return OLD;
  end if;

  if private.get_user_org_role(OLD.id, caller_id) is distinct from 'owner' then
    raise exception 'Only organization owners can delete workspaces.' using errcode = '42501';
  end if;

  perform pg_advisory_xact_lock(hashtext('max_owned_orgs'), hashtext(caller_id::text));

  if not exists (
    select 1 from public.organization_members
    where user_id = caller_id and organization_id <> OLD.id
  ) then
    raise exception 'SoleWorkspace: The only workspace cannot be deleted.'
      using errcode = '42501';
  end if;

  return OLD;
end;
$$;

revoke execute on function private.prevent_last_organization_deletion() from public, anon, authenticated;

create trigger trg_prevent_last_organization_deletion
  before delete on public.organizations
  for each row execute function private.prevent_last_organization_deletion();

commit;
