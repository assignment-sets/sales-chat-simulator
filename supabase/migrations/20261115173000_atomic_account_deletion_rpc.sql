-- Migration: Atomic account deletion pre-cleanup RPC
-- Locks user's organizations in deterministic order to prevent TOCTOU races
-- with concurrent member joins, validates sole-owner constraints, deletes
-- sole-member organizations, and removes pending invitations for the user's email.

create or replace function public.prepare_account_deletion(
  target_user_id uuid,
  target_email text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  org_rec record;
  all_org_ids uuid[] := '{}';
  sole_org_ids uuid[] := '{}';
  user_chats_json jsonb := '[]'::jsonb;
  total_members int;
  owner_count int;
  clean_email text;
begin
  if target_user_id is null then
    raise exception 'target_user_id is required';
  end if;

  -- Lock every organization the user belongs to in deterministic id order
  -- so concurrent member additions (FK FOR KEY SHARE on organizations) or
  -- concurrent owner deletions serialize cleanly.
  for org_rec in
    select o.id, o.name, om.role
    from public.organizations o
    join public.organization_members om on om.organization_id = o.id
    where om.user_id = target_user_id
    order by o.id
    for update of o
  loop
    all_org_ids := array_append(all_org_ids, org_rec.id);

    select
      count(*)::int,
      count(*) filter (where role = 'owner')::int
    into total_members, owner_count
    from public.organization_members
    where organization_id = org_rec.id;

    if org_rec.role = 'owner' and total_members > 1 and owner_count <= 1 then
      raise exception 'SOLE_OWNER_CONFLICT:%',
        coalesce(nullif(trim(org_rec.name), ''), 'your organization')
        using errcode = 'P0001';
    end if;

    if total_members = 1 then
      sole_org_ids := array_append(sole_org_ids, org_rec.id);
    end if;
  end loop;

  -- Collect chat identifiers for cache invalidation before cascading org deletes
  select coalesce(
    jsonb_agg(jsonb_build_object('id', c.id, 'organization_id', c.organization_id)),
    '[]'::jsonb
  )
  into user_chats_json
  from public.chats c
  where c.user_id = target_user_id;

  -- Atomically delete sole-member organizations (cascades chats, messages, billing, etc.)
  if coalesce(array_length(sole_org_ids, 1), 0) > 0 then
    delete from public.organizations
    where id = any(sole_org_ids);
  end if;

  -- Remove any pending invitations addressed to this user's email
  clean_email := lower(trim(coalesce(target_email, '')));
  if clean_email <> '' then
    delete from public.organization_invitations
    where lower(email) = clean_email;
  end if;

  return jsonb_build_object(
    'all_org_ids', to_jsonb(all_org_ids),
    'sole_org_ids', to_jsonb(sole_org_ids),
    'user_chats', user_chats_json
  );
end;
$$;

revoke execute on function public.prepare_account_deletion(uuid, text) from public, anon, authenticated;
grant execute on function public.prepare_account_deletion(uuid, text) to service_role;
