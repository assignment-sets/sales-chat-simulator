-- Migration: Enforce active Dodo subscription state for paid plan entitlements
-- 1. Add private.get_effective_org_plan_tier(target_org_id) verifying linked dodo_subscriptions
-- 2. Enforce effective tier inside public.create_chat_with_quota and private.enforce_chat_monthly_quota
-- 3. Enforce effective tier inside "Org members can select chats" RLS policy

create or replace function private.get_effective_org_plan_tier(target_org_id uuid)
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  org_plan_tier text;
  linked_sub_id text;
  sub_row record;
begin
  select o.plan_tier, o.dodo_subscription_id
  into org_plan_tier, linked_sub_id
  from public.organizations o
  where o.id = target_org_id;

  if org_plan_tier is null or org_plan_tier = 'starter' then
    return 'starter';
  end if;

  -- Workspaces without a linked Dodo subscription retain their stored tier
  if linked_sub_id is null then
    return org_plan_tier;
  end if;

  select ds.status, ds.plan_tier, ds.current_period_end, ds.cancel_at_period_end
  into sub_row
  from public.dodo_subscriptions ds
  where ds.id = linked_sub_id;

  if not found then
    return 'starter';
  end if;

  if sub_row.status = 'active' then
    return coalesce(sub_row.plan_tier, org_plan_tier);
  end if;

  if sub_row.status = 'cancelled'
     and sub_row.cancel_at_period_end
     and sub_row.current_period_end is not null
     and sub_row.current_period_end > now() then
    return coalesce(sub_row.plan_tier, org_plan_tier);
  end if;

  if sub_row.status = 'past_due'
     and (sub_row.current_period_end is null or sub_row.current_period_end > now()) then
    return coalesce(sub_row.plan_tier, org_plan_tier);
  end if;

  return 'starter';
end;
$$;

revoke execute on function private.get_effective_org_plan_tier(uuid) from public, anon, authenticated;

-- Update public.create_chat_with_quota to verify effective subscription tier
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
  caller_id uuid;
  caller_role text;
  stored_org_tier text;
  current_org_tier text;
  max_simulations int;
  current_month_simulations bigint;
  start_of_month timestamptz;
  new_chat record;
begin
  caller_id := (select auth.uid());
  if caller_id is null then
    raise exception 'Unauthorized';
  end if;

  caller_role := private.get_user_org_role(target_org_id, caller_id);
  if caller_role is null then
    raise exception 'Forbidden: Caller is not a member of this organization';
  end if;

  -- Lock organization row exclusively for quota calculation to prevent concurrency race
  select plan_tier into stored_org_tier
  from public.organizations
  where id = target_org_id
  for update;

  if stored_org_tier is null then
    raise exception 'Organization not found';
  end if;

  current_org_tier := private.get_effective_org_plan_tier(target_org_id);

  -- Determine limit based on effective plan_tier: starter 10, solo 50, team 200, scale 600
  if current_org_tier = 'scale' then
    max_simulations := 600;
  elsif current_org_tier = 'team' or current_org_tier = 'pro' then
    max_simulations := 200;
  elsif current_org_tier = 'solo' then
    max_simulations := 50;
  else
    max_simulations := 10;
  end if;

  start_of_month := date_trunc('month', now() at time zone 'UTC') at time zone 'UTC';

  select coalesce(
    (
      select osu.simulations_created
      from public.organization_simulation_usage osu
      where osu.organization_id = target_org_id
        and osu.period_start = start_of_month
    ),
    0::bigint
  )
  into current_month_simulations;

  if current_month_simulations >= max_simulations then
    raise exception 'QuotaExceeded: Monthly simulation limit reached (%/% on % plan). Upgrade your workspace for more monthly sessions.',
      current_month_simulations, max_simulations, current_org_tier;
  end if;

  -- Insert chat; BEFORE INSERT trigger trg_enforce_chat_monthly_quota increments the ledger
  insert into public.chats (
    user_id,
    organization_id,
    product_name,
    product_description,
    status
  )
  values (
    caller_id,
    target_org_id,
    trim(target_product_name),
    trim(target_product_description),
    'ACTIVE'
  )
  returning *
  into new_chat;

  return to_jsonb(new_chat);
end;
$$;

revoke execute on function public.create_chat_with_quota(uuid, text, text) from public, anon;
grant execute on function public.create_chat_with_quota(uuid, text, text) to authenticated;

-- Update private.enforce_chat_monthly_quota to enforce effective subscription tier
create or replace function private.enforce_chat_monthly_quota()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  stored_org_tier text;
  org_tier text;
  quota_limit integer;
  used_count bigint;
  start_of_month timestamptz;
begin
  -- Prevent non-privileged callers from backdating created_at or pre-populating server-managed fields
  if current_user not in ('service_role', 'postgres') then
    NEW.created_at := now();
    NEW.updated_at := now();
    NEW.tokens_used := 0;
    NEW.score := null;
    NEW.evaluation_outcome := null;
    NEW.evaluation_summary := null;
    NEW.ai_feedback := null;
  else
    NEW.created_at := coalesce(NEW.created_at, now());
    NEW.updated_at := coalesce(NEW.updated_at, now());
  end if;

  -- If chat is not assigned to an organization (legacy fallback), allow insert
  if NEW.organization_id is null then
    return NEW;
  end if;

  -- Lock organization row to serialize concurrent inserts
  select plan_tier into stored_org_tier
  from public.organizations
  where id = NEW.organization_id
  for update;

  org_tier := private.get_effective_org_plan_tier(NEW.organization_id);

  quota_limit := case org_tier
    when 'scale' then 600
    when 'team' then 200
    when 'pro' then 200
    when 'solo' then 50
    else 10 -- starter
  end;

  start_of_month := date_trunc('month', NEW.created_at at time zone 'UTC') at time zone 'UTC';

  select coalesce(
    (
      select osu.simulations_created
      from public.organization_simulation_usage osu
      where osu.organization_id = NEW.organization_id
        and osu.period_start = start_of_month
    ),
    0::bigint
  )
  into used_count;

  if used_count >= quota_limit then
    raise exception 'QuotaExceeded: Monthly simulation limit reached (%/% on % plan). Upgrade your workspace for more monthly sessions.',
      used_count, quota_limit, org_tier;
  end if;

  insert into public.organization_simulation_usage (
    organization_id,
    period_start,
    simulations_created
  )
  values (
    NEW.organization_id,
    start_of_month,
    1
  )
  on conflict (organization_id, period_start) do update
  set simulations_created = public.organization_simulation_usage.simulations_created + 1,
      updated_at = now();

  return NEW;
end;
$$;

-- Update team transcript RLS policy to verify effective subscription tier
drop policy if exists "Org members can select chats" on public.chats;
create policy "Org members can select chats"
  on public.chats for select to authenticated
  using (
    private.is_org_member(organization_id, (select auth.uid()))
    and (
      user_id = (select auth.uid())
      or (
        private.get_user_org_role(organization_id, (select auth.uid())) in ('owner', 'admin')
        and private.get_effective_org_plan_tier(chats.organization_id) in ('team', 'scale')
      )
    )
  );
