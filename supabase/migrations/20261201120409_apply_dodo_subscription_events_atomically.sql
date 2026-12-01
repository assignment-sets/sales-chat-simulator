begin;

-- Preserve the historical delivery timestamps. Only occurrence timestamps
-- recorded by this RPC can be compared to later events.
alter table public.dodo_subscriptions
  add column last_webhook_event_at timestamptz;

create function public.apply_dodo_subscription_event(
  target_org_id uuid,
  target_subscription_id text,
  event_at timestamptz,
  subscription_changes jsonb,
  initial_subscription jsonb default null,
  link_customer_id text default null
)
returns text
language plpgsql
security invoker
set search_path = ''
as $$
declare
  org_customer_id text;
  subscription public.dodo_subscriptions%rowtype;
  best_id text;
  best_tier text;
begin
  if event_at is null or nullif(btrim(target_subscription_id), '') is null then
    raise exception 'Subscription ID and event time are required';
  end if;

  -- Serialize all subscription events for this workspace and match the
  -- parent-first locking used by organization deletion.
  select o.dodo_customer_id into org_customer_id
  from public.organizations o
  where o.id = target_org_id
  for update;

  if not found then
    return 'organization_missing';
  end if;

  select ds.* into subscription
  from public.dodo_subscriptions ds
  where ds.id = target_subscription_id
  for update;

  if found then
    if subscription.organization_id is distinct from target_org_id then
      raise exception 'Subscription belongs to a different organization' using errcode = '42501';
    end if;

    -- The already committed event wins an equal-time tie, including retries.
    if event_at <= subscription.last_webhook_event_at then
      return 'stale';
    end if;

    subscription := jsonb_populate_record(subscription, subscription_changes - 'customer_id');

    update public.dodo_subscriptions ds
    set status = subscription.status,
        customer_id = coalesce(nullif(subscription.customer_id, ''), link_customer_id, ''),
        plan_tier = subscription.plan_tier,
        current_period_start = subscription.current_period_start,
        current_period_end = subscription.current_period_end,
        cancel_at_period_end = subscription.cancel_at_period_end,
        last_webhook_event_at = event_at
    where ds.id = target_subscription_id
      and ds.organization_id = target_org_id;
  else
    if initial_subscription is null then
      return 'subscription_missing';
    end if;

    subscription := jsonb_populate_record(null::public.dodo_subscriptions, initial_subscription);

    insert into public.dodo_subscriptions (
      id, organization_id, customer_id, status, plan_tier, current_period_start,
      current_period_end, cancel_at_period_end, last_webhook_event_at
    ) values (
      target_subscription_id, target_org_id,
      coalesce(nullif(subscription.customer_id, ''), org_customer_id, ''),
      subscription.status, subscription.plan_tier, subscription.current_period_start,
      subscription.current_period_end, coalesce(subscription.cancel_at_period_end, false), event_at
    );
  end if;

  if link_customer_id is not null and (
    (org_customer_id is not null and org_customer_id <> link_customer_id)
    or (nullif(subscription.customer_id, '') is not null and subscription.customer_id <> link_customer_id)
  ) then
    raise exception 'Subscription customer does not match the workspace billing account' using errcode = '42501';
  end if;

  -- Apply the same active, cancellation, and grace-period rules as the
  -- effective-tier reader, using only the rows that survived ordering checks.
  select ds.id, ds.plan_tier into best_id, best_tier
  from public.dodo_subscriptions ds
  where ds.organization_id = target_org_id
    and (
      ds.status = 'active'
      or (ds.current_period_end > now() and (
        ds.status = 'past_due' or (ds.status = 'cancelled' and ds.cancel_at_period_end)
      ))
    )
  order by case ds.plan_tier when 'scale' then 3 when 'team' then 2 else 1 end desc,
    ds.last_webhook_event_at desc nulls last, ds.updated_at desc, ds.id
  limit 1;

  update public.organizations o
  set plan_tier = coalesce(best_tier, 'starter'),
      dodo_subscription_id = best_id,
      dodo_customer_id = coalesce(org_customer_id, link_customer_id)
  where o.id = target_org_id;

  if link_customer_id is not null and best_id is distinct from target_subscription_id then
    return 'applied_secondary';
  end if;

  return 'applied';
end;
$$;

revoke execute on function public.apply_dodo_subscription_event(uuid, text, timestamptz, jsonb, jsonb, text)
from public, anon, authenticated;
grant execute on function public.apply_dodo_subscription_event(uuid, text, timestamptz, jsonb, jsonb, text)
to service_role;

commit;
