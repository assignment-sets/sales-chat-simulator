-- Migration: Append-only monthly simulation quota ledger & immutable public.chats columns
--
-- Fixes Step 4:
-- 1. Replaces mutable COUNT(*) FROM public.chats quota checks with an append-only
--    per-organization UTC-month ledger (`public.organization_simulation_usage`),
--    so deleting chats never resets monthly simulation quotas.
-- 2. Forces server-side timestamps & resets server-managed fields on INSERT for
--    non-privileged callers, preventing client-supplied `created_at` backdating.
-- 3. Locks immutable/server-managed columns on `public.chats` UPDATE for
--    non-privileged callers (`authenticated`, `anon`).

-- 1. Append-only monthly simulation usage ledger
create table if not exists public.organization_simulation_usage (
  organization_id uuid not null references public.organizations(id) on delete cascade,
  period_start timestamptz not null,
  simulations_created bigint not null default 0 check (simulations_created >= 0),
  updated_at timestamptz not null default now(),
  primary key (organization_id, period_start)
);

alter table public.organization_simulation_usage enable row level security;

drop policy if exists "Org members can read simulation usage" on public.organization_simulation_usage;
create policy "Org members can read simulation usage"
  on public.organization_simulation_usage for select
  to authenticated
  using (private.is_org_member(organization_id, (select auth.uid())));

-- 2. Backfill current UTC month from existing chats so active workspaces keep accurate counts
insert into public.organization_simulation_usage (
  organization_id,
  period_start,
  simulations_created
)
select
  c.organization_id,
  date_trunc('month', now() at time zone 'UTC') at time zone 'UTC',
  count(*)::bigint
from public.chats c
where c.organization_id is not null
  and c.created_at >= (date_trunc('month', now() at time zone 'UTC') at time zone 'UTC')
group by c.organization_id
on conflict (organization_id, period_start) do update
set simulations_created = greatest(
      public.organization_simulation_usage.simulations_created,
      excluded.simulations_created
    ),
    updated_at = now();

-- 3. Update get_org_monthly_simulation_count to read from the append-only ledger
create or replace function public.get_org_monthly_simulation_count(target_org_id uuid)
returns bigint
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  caller_id uuid := (select auth.uid());
  start_of_month timestamptz;
begin
  if caller_id is null then
    raise exception 'Unauthorized' using errcode = '42501';
  end if;
  if not private.is_org_member(target_org_id, caller_id) then
    raise exception 'Forbidden' using errcode = '42501';
  end if;

  start_of_month := date_trunc('month', now() at time zone 'UTC') at time zone 'UTC';

  return coalesce(
    (
      select osu.simulations_created
      from public.organization_simulation_usage osu
      where osu.organization_id = target_org_id
        and osu.period_start = start_of_month
    ),
    0::bigint
  );
end;
$$;

revoke execute on function public.get_org_monthly_simulation_count(uuid) from public, anon;
grant execute on function public.get_org_monthly_simulation_count(uuid) to authenticated;

-- 4. Update public.create_chat_with_quota to read from the append-only ledger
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
  select plan_tier into current_org_tier
  from public.organizations
  where id = target_org_id
  for update;

  if current_org_tier is null then
    raise exception 'Organization not found';
  end if;

  -- Determine limit based on plan_tier: starter 10, solo 50, team 200, scale 600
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

-- 5. Update private.enforce_chat_monthly_quota trigger:
--    - Force server-side created_at/updated_at & zero server-managed fields for non-privileged callers
--    - Enforce quota and atomically increment organization_simulation_usage
create or replace function private.enforce_chat_monthly_quota()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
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

  -- Lock organization row to serialize concurrent inserts and read authoritative plan_tier
  select plan_tier into org_tier
  from public.organizations
  where id = NEW.organization_id
  for update;

  if org_tier is null then
    org_tier := 'starter';
  end if;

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

-- 6. Prevent authenticated/anon callers from mutating immutable or server-managed columns on public.chats
create or replace function private.prevent_chat_immutable_column_update()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if current_user in ('service_role', 'postgres') then
    return NEW;
  end if;

  if NEW.created_at is distinct from OLD.created_at
     or NEW.organization_id is distinct from OLD.organization_id
     or NEW.user_id is distinct from OLD.user_id
     or NEW.tokens_used is distinct from OLD.tokens_used
     or NEW.score is distinct from OLD.score
     or NEW.evaluation_outcome is distinct from OLD.evaluation_outcome
     or NEW.evaluation_summary is distinct from OLD.evaluation_summary
     or NEW.ai_feedback is distinct from OLD.ai_feedback then
    raise exception 'Forbidden: Direct modification of immutable or server-managed chat columns is prohibited'
      using errcode = '42501';
  end if;

  return NEW;
end;
$$;

drop trigger if exists trg_prevent_chat_immutable_column_update on public.chats;
create trigger trg_prevent_chat_immutable_column_update
  before update on public.chats
  for each row
  execute function private.prevent_chat_immutable_column_update();
