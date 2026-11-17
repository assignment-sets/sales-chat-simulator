-- Team transcript access requires both an oversight role and its plan entitlement.
drop policy if exists "Org members can select chats" on public.chats;
create policy "Org members can select chats"
  on public.chats for select to authenticated
  using (
    private.is_org_member(organization_id, (select auth.uid()))
    and (
      user_id = (select auth.uid())
      or (
        private.get_user_org_role(organization_id, (select auth.uid())) in ('owner', 'admin')
        and exists (
          select 1 from public.organizations o
          where o.id = chats.organization_id
            and o.plan_tier in ('team', 'scale')
        )
      )
    )
  );

drop policy if exists "Org members can select messages" on public.messages;
create policy "Org members can select messages"
  on public.messages for select to authenticated
  using (
    -- The parent SELECT policy is authoritative, including chat authorship.
    -- Message authorship must not expose a peer's transcript.
    exists (select 1 from public.chats c where c.id = messages.chat_id)
  );

-- Counts must remain organization-wide even when transcript reads are personal.
create or replace function public.get_org_monthly_simulation_count(target_org_id uuid)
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
    select count(*) from public.chats
    where organization_id = target_org_id
      and created_at >= date_trunc('month', now() at time zone 'UTC') at time zone 'UTC'
  );
end;
$$;

revoke execute on function public.get_org_monthly_simulation_count(uuid) from public, anon;
grant execute on function public.get_org_monthly_simulation_count(uuid) to authenticated;
