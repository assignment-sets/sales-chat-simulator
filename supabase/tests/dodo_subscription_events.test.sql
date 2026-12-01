begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(15);

insert into public.organizations (id, name, slug) values
  ('95000000-0000-0000-0000-000000000001', 'Webhook workspace', 'webhook-workspace'),
  ('95000000-0000-0000-0000-000000000002', 'Other workspace', 'webhook-other-workspace');

insert into public.dodo_subscriptions (
  id, organization_id, customer_id, status, plan_tier, last_webhook_timestamp
) values (
  'sub_order_team', '95000000-0000-0000-0000-000000000001', '', 'on_hold', 'team',
  '2099-01-01T00:00:00Z'
);

select ok(
  not has_function_privilege(
    'authenticated', 'public.apply_dodo_subscription_event(uuid,text,timestamptz,jsonb,jsonb,text)', 'execute'
  ),
  'Authenticated users cannot apply subscription events'
);

set local role service_role;
select is(
  public.apply_dodo_subscription_event(
    '95000000-0000-0000-0000-000000000001', 'sub_order_team', '2026-12-01T10:00:00.123456Z',
    '{"status":"active"}', link_customer_id => 'cus_webhook_test'
  ), 'applied',
  'A legacy delivery timestamp does not override the first signed occurrence timestamp'
);
select is(
  (select customer_id from public.dodo_subscriptions where id = 'sub_order_team'),
  'cus_webhook_test', 'Activation fills an originally empty customer ID'
);
select is(
  (select plan_tier from public.organizations where slug = 'webhook-workspace'),
  'team', 'Activation reconciles the workspace tier'
);
select is(
  public.apply_dodo_subscription_event(
    '95000000-0000-0000-0000-000000000001', 'sub_order_scale', '2026-12-01T10:01:00Z',
    '{"status":"active"}', '{"customer_id":"cus_webhook_test","status":"active","plan_tier":"scale"}',
    'cus_webhook_test'
  ), 'applied',
  'Activation creates a subscription with no existing row'
);
select is(
  (select dodo_subscription_id from public.organizations where slug = 'webhook-workspace'),
  'sub_order_scale', 'Reconciliation chooses the highest entitling tier'
);
select is(
  public.apply_dodo_subscription_event(
    '95000000-0000-0000-0000-000000000001', 'sub_order_scale', '2026-12-01T10:02:00Z',
    '{"status":"on_hold"}'
  ), 'applied',
  'A newer event changes subscription status'
);
select is(
  public.apply_dodo_subscription_event(
    '95000000-0000-0000-0000-000000000001', 'sub_order_scale', '2026-12-01T10:01:01Z',
    '{"status":"active"}'
  ), 'stale',
  'An older occurrence cannot reactivate a subscription'
);
select is(
  public.apply_dodo_subscription_event(
    '95000000-0000-0000-0000-000000000001', 'sub_order_scale', '2026-12-01T10:02:00Z',
    '{"status":"active"}'
  ), 'stale',
  'An equal-time delivery cannot replace the committed event'
);
select is(
  (select dodo_subscription_id from public.organizations where slug = 'webhook-workspace'),
  'sub_order_team', 'The workspace retains its remaining entitling subscription'
);
select is(
  public.apply_dodo_subscription_event(
    '95000000-0000-0000-0000-000000000001', 'sub_order_team', '2026-12-01T10:03:00Z',
    jsonb_build_object('status', 'cancelled', 'cancel_at_period_end', true, 'current_period_end', now() + interval '1 day')
  ), 'applied',
  'The current paid period is stored with cancellation'
);
select is(
  (select plan_tier from public.organizations where slug = 'webhook-workspace'),
  'team', 'A cancellation scheduled for period end retains paid entitlement'
);
select is(
  public.apply_dodo_subscription_event(
    '95000000-0000-0000-0000-000000000001', 'sub_order_team', '2026-12-01T10:04:00Z',
    '{"status":"expired","current_period_end":null}'
  ), 'applied',
  'Expiry applies after a newer signed occurrence'
);
select is(
  (select plan_tier from public.organizations where slug = 'webhook-workspace'),
  'starter', 'Expiry of the last entitling subscription restores Starter'
);
select throws_ok(
  $$select public.apply_dodo_subscription_event(
    '95000000-0000-0000-0000-000000000002', 'sub_order_team', '2026-12-01T10:05:00Z',
    '{"status":"active"}'
  )$$,
  '42501', 'Subscription belongs to a different organization',
  'A different workspace cannot take an existing subscription'
);

reset role;
select * from finish();
rollback;
