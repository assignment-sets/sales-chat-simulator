-- Migration: Lock down direct PostgREST INSERT and billing column UPDATE on public.organizations
--
-- Fixes Step 22:
-- 1. Drops the direct PostgREST INSERT RLS policy on public.organizations.
--    All legitimate organization creation flows through public.create_organization_with_owner
--    (SECURITY DEFINER), which enforces the 3-org cap and initializes plan_tier = 'starter'
--    with NULL billing identifiers.
-- 2. Redefines private.prevent_direct_plan_tier_update() as SECURITY INVOKER so that
--    current_user reflects the actual executing role (e.g., 'authenticated' vs 'service_role')
--    instead of always evaluating to 'postgres'.
-- 3. Extends private.prevent_direct_plan_tier_update() and trg_prevent_direct_plan_tier_update
--    to BEFORE INSERT OR UPDATE and protects plan_tier, dodo_customer_id, and
--    dodo_subscription_id from unauthorized client-side modification or injection.

begin;

-- 1. Remove direct PostgREST INSERT access on public.organizations
drop policy if exists "Authenticated users can create organizations" on public.organizations;

-- 2. Replace trigger function as SECURITY INVOKER with INSERT + UPDATE billing column protection
create or replace function private.prevent_direct_plan_tier_update()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  -- Allow trusted backend/admin roles (service_role webhooks, migrations, SECURITY DEFINER RPCs)
  -- or explicit transaction-local authorization flag set by update_organization_plan_tier.
  if current_user in ('service_role', 'postgres', 'supabase_admin')
     or current_setting('app.allow_plan_tier_update', true) = 'true' then
    return NEW;
  end if;

  if TG_OP = 'INSERT' then
    if NEW.plan_tier is distinct from 'starter'
       or NEW.dodo_customer_id is not null
       or NEW.dodo_subscription_id is not null then
      raise exception 'Direct insertion of paid plan_tier or billing identifiers is prohibited.'
        using errcode = '42501';
    end if;
    return NEW;
  end if;

  if TG_OP = 'UPDATE' then
    if NEW.plan_tier is distinct from OLD.plan_tier
       or NEW.dodo_customer_id is distinct from OLD.dodo_customer_id
       or NEW.dodo_subscription_id is distinct from OLD.dodo_subscription_id then
      raise exception 'Direct modification of organization plan_tier or billing identifiers is prohibited. Use authorized billing endpoints.'
        using errcode = '42501';
    end if;
    return NEW;
  end if;

  return NEW;
end;
$$;

revoke execute on function private.prevent_direct_plan_tier_update() from public, anon, authenticated;

-- 3. Attach trigger to both INSERT and UPDATE on public.organizations
drop trigger if exists trg_prevent_direct_plan_tier_update on public.organizations;
create trigger trg_prevent_direct_plan_tier_update
  before insert or update on public.organizations
  for each row
  execute function private.prevent_direct_plan_tier_update();

commit;
