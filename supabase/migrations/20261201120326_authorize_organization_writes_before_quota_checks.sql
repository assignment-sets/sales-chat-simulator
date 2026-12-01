begin;

-- A downgrade preserves membership and history. Solo and Starter have one
-- writable seat. If legacy data has multiple owners, use the earliest owner.
create function private.can_write_organization(target_org_id uuid, target_user_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  member_role text;
begin
  select role into member_role
  from public.organization_members
  where organization_id = target_org_id and user_id = target_user_id;

  if not found then
    return false;
  end if;

  if private.get_effective_org_plan_tier(target_org_id) not in ('starter', 'solo') then
    return true;
  end if;

  if member_role <> 'owner' then
    return false;
  end if;

  return target_user_id is not distinct from (
    select user_id
    from public.organization_members
    where organization_id = target_org_id and role = 'owner'
    order by created_at, user_id
    limit 1
  );
end;
$$;

revoke execute on function private.can_write_organization(uuid, uuid) from public, anon;
grant execute on function private.can_write_organization(uuid, uuid) to authenticated, service_role;

-- The application can check its own seat before starting billable work.
create function public.can_write_organization(target_org_id uuid)
returns boolean
language sql
security invoker
set search_path = ''
as $$
  select private.can_write_organization(target_org_id, (select auth.uid()));
$$;

revoke execute on function public.can_write_organization(uuid) from public, anon;
grant execute on function public.can_write_organization(uuid) to authenticated;

-- Authorize before the privileged quota and chat-state triggers lock or inspect
-- the requested parent. Ordinary RLS INSERT checks execute after these triggers.
create function private.authorize_simulation_insert()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  caller_id uuid := (select auth.uid());
  allowed boolean;
begin
  if current_user in ('postgres', 'supabase_admin', 'service_role') then
    return NEW;
  end if;

  if caller_id is not null and NEW.user_id = caller_id then
    if TG_TABLE_NAME = 'chats' then
      allowed := private.can_write_organization(NEW.organization_id, caller_id);
    else
      select private.can_write_organization(c.organization_id, caller_id) into allowed
      from public.chats c
      where c.id = NEW.chat_id and c.user_id = caller_id;
    end if;
  end if;

  if allowed is distinct from true then
    raise exception 'WorkspaceWriteDenied: You do not have write access to this workspace.'
      using errcode = '42501';
  end if;

  return NEW;
end;
$$;

revoke execute on function private.authorize_simulation_insert() from public, anon, authenticated;

create trigger trg_aa_authorize_simulation_insert
  before insert on public.chats
  for each row execute function private.authorize_simulation_insert();

create trigger trg_aa_authorize_simulation_insert
  before insert on public.messages
  for each row execute function private.authorize_simulation_insert();

-- Membership and invitation INSERTs already require a trusted RPC. Enforce
-- that before the seat quota trigger reads the organization under elevated rights.
create function private.reject_direct_org_seat_insert()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if current_user not in ('postgres', 'supabase_admin', 'service_role') then
    raise exception 'Direct workspace seat insertion is prohibited.' using errcode = '42501';
  end if;

  return NEW;
end;
$$;

revoke execute on function private.reject_direct_org_seat_insert() from public, anon, authenticated;

create trigger trg_aa_reject_direct_org_seat_insert
  before insert on public.organization_members
  for each row execute function private.reject_direct_org_seat_insert();

create trigger trg_aa_reject_direct_org_seat_insert
  before insert on public.organization_invitations
  for each row execute function private.reject_direct_org_seat_insert();

create policy "Writable seats can insert simulations"
  on public.chats as restrictive for insert to authenticated
  with check (private.can_write_organization(organization_id, (select auth.uid())));

create policy "Writable seats can update simulations"
  on public.chats as restrictive for update to authenticated
  using (private.can_write_organization(organization_id, (select auth.uid())))
  with check (private.can_write_organization(organization_id, (select auth.uid())));

create policy "Writable seats can delete simulations"
  on public.chats as restrictive for delete to authenticated
  using (private.can_write_organization(organization_id, (select auth.uid())));

create policy "Writable seats can insert simulation messages"
  on public.messages as restrictive for insert to authenticated
  with check (
    exists (
      select 1 from public.chats c
      where c.id = messages.chat_id and private.can_write_organization(c.organization_id, (select auth.uid()))
    )
  );

create policy "Writable seats can update workspace settings"
  on public.organizations as restrictive for update to authenticated
  using (private.can_write_organization(id, (select auth.uid())))
  with check (private.can_write_organization(id, (select auth.uid())));

create policy "Writable seats can delete workspaces"
  on public.organizations as restrictive for delete to authenticated
  using (private.can_write_organization(id, (select auth.uid())));

create policy "Writable seats can update workspace members"
  on public.organization_members as restrictive for update to authenticated
  using (private.can_write_organization(organization_id, (select auth.uid())))
  with check (private.can_write_organization(organization_id, (select auth.uid())));

create policy "Read-only seats can remove only their own membership"
  on public.organization_members as restrictive for delete to authenticated
  using (
    user_id = (select auth.uid())
    or private.can_write_organization(organization_id, (select auth.uid()))
  );

create policy "Writable seats can revoke workspace invitations"
  on public.organization_invitations as restrictive for delete to authenticated
  using (private.can_write_organization(organization_id, (select auth.uid())));

create or replace function public.create_chat_with_quota(
  target_org_id uuid,
  target_product_name text,
  target_product_description text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller_id uuid := (select auth.uid());
  new_chat public.chats%rowtype;
begin
  if caller_id is null or not private.is_org_member(target_org_id, caller_id) then
    raise exception 'WorkspaceWriteDenied: You do not have write access to this workspace.'
      using errcode = '42501';
  end if;

  perform 1 from public.organizations where id = target_org_id for update;

  perform 1
  from public.organization_members
  where organization_id = target_org_id and user_id = caller_id
  for share;

  if not found or private.can_write_organization(target_org_id, caller_id) is distinct from true then
    raise exception 'WorkspaceWriteDenied: You do not have write access to this workspace.'
      using errcode = '42501';
  end if;

  -- This shares the authoritative quota trigger with direct INSERTs.
  insert into public.chats (user_id, organization_id, product_name, product_description, status)
  values (caller_id, target_org_id, trim(target_product_name), trim(target_product_description), 'ACTIVE')
  returning * into new_chat;

  return to_jsonb(new_chat);
end;
$$;

revoke execute on function public.create_chat_with_quota(uuid, text, text) from public, anon;
grant execute on function public.create_chat_with_quota(uuid, text, text) to authenticated;

commit;
