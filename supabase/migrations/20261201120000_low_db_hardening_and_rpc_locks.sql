-- Migration: Low-severity DB hardening, organization column immutability,
-- service_role RPC lock for get_invitation_by_token, and strict past_due parity.
--
-- 1. #21: Reject direct client-side updates to organizations.created_by and
--    organizations.created_at in private.prevent_direct_plan_tier_update()
--    (SECURITY INVOKER, errcode 42501).
-- 2. #26: Restrict public.get_invitation_by_token(text) EXECUTE to service_role only.
-- 3. #23: Require current_period_end IS NOT NULL AND current_period_end > now()
--    for past_due subscriptions in private.get_effective_org_plan_tier(uuid),
--    matching TypeScript fail-closed semantics.

begin;

-- ============================================================================
-- #21: Enforce immutability of organizations.created_by and created_at
-- ============================================================================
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
  elsif TG_OP = 'UPDATE' then
    if NEW.plan_tier is distinct from OLD.plan_tier
       or NEW.dodo_customer_id is distinct from OLD.dodo_customer_id
       or NEW.dodo_subscription_id is distinct from OLD.dodo_subscription_id then
      raise exception 'Direct modification of organization plan_tier or billing identifiers is prohibited. Use authorized billing endpoints.'
        using errcode = '42501';
    end if;

    if NEW.created_by is distinct from OLD.created_by
       or NEW.created_at is distinct from OLD.created_at then
      raise exception 'Direct modification of organization created_by or created_at is prohibited.'
        using errcode = '42501';
    end if;

    return NEW;
  end if;

  return NEW;
end;
$$;

revoke execute on function private.prevent_direct_plan_tier_update() from public, anon, authenticated;

-- ============================================================================
-- #26: Lock public.get_invitation_by_token(text) to service_role only
-- ============================================================================
revoke execute on function public.get_invitation_by_token(text) from public, anon, authenticated;
grant execute on function public.get_invitation_by_token(text) to service_role;

-- ============================================================================
-- #23: Strict fail-closed past_due parity in private.get_effective_org_plan_tier
-- ============================================================================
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
     and sub_row.current_period_end is not null
     and sub_row.current_period_end > now() then
    return coalesce(sub_row.plan_tier, org_plan_tier);
  end if;

  return 'starter';
end;
$$;

revoke execute on function private.get_effective_org_plan_tier(uuid) from public, anon;
grant execute on function private.get_effective_org_plan_tier(uuid) to authenticated, service_role;

commit;
