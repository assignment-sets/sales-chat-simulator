begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(9);

insert into auth.users (id, email, email_confirmed_at)
values ('94000000-0000-0000-0000-000000000001', 'billing-delete-owner@example.test', now());

insert into public.organizations (id, name, slug, created_by, plan_tier)
values ('95000000-0000-0000-0000-000000000001', 'Billing deletion test', 'billing-deletion-test',
  '94000000-0000-0000-0000-000000000001', 'team');

insert into public.organization_members (organization_id, user_id, role)
values ('95000000-0000-0000-0000-000000000001', '94000000-0000-0000-0000-000000000001', 'owner');

insert into public.dodo_subscriptions (id, organization_id, customer_id, status, plan_tier)
values ('billing-delete-sub', '95000000-0000-0000-0000-000000000001', 'billing-delete-customer', 'paused', 'team');

select throws_ok(
  $$delete from public.organizations where id = '95000000-0000-0000-0000-000000000001'$$,
  'P0001', 'WorkspaceBillingConflict:Billing deletion test',
  'Deleting the workspace cannot orphan a nonterminal subscription'
);
select throws_ok(
  $$delete from auth.users where id = '94000000-0000-0000-0000-000000000001'$$,
  'P0001', 'WorkspaceBillingConflict:Billing deletion test',
  'Deleting the Auth user cannot orphan a nonterminal subscription'
);
select is(
  (select count(*) from public.organization_members where user_id = '94000000-0000-0000-0000-000000000001'),
  1::bigint, 'Blocked account deletion keeps the workspace membership'
);

update public.dodo_subscriptions set status = 'cancelled' where id = 'billing-delete-sub';
select lives_ok(
  $$select public.reserve_workspace_checkout('95000000-0000-0000-0000-000000000001', '94000000-0000-0000-0000-000000000001')$$,
  'The workspace owner can reserve a checkout through the trusted backend'
);
select ok(
  not has_function_privilege('authenticated', 'public.reserve_workspace_checkout(uuid, uuid)', 'execute'),
  'Authenticated callers cannot create checkout reservations directly'
);
select throws_ok(
  $$select public.preview_account_deletion('94000000-0000-0000-0000-000000000001')$$,
  'P0001', 'WorkspaceBillingConflict:Billing deletion test',
  'A pending checkout blocks account deletion even without a live subscription record'
);
update private.workspace_checkout_reservations set expires_at = now() - interval '1 hour';

select is(
  public.prepare_account_deletion('94000000-0000-0000-0000-000000000001')->'sole_org_ids',
  '["95000000-0000-0000-0000-000000000001"]'::jsonb,
  'Legacy account preparation still returns a successful preview'
);
select is(
  (select count(*) from public.organizations where id = '95000000-0000-0000-0000-000000000001'),
  1::bigint, 'Legacy account preparation preserves all workspace data'
);
delete from auth.users where id = '94000000-0000-0000-0000-000000000001';
select is(
  (select count(*) from public.organizations where id = '95000000-0000-0000-0000-000000000001'),
  0::bigint, 'Successful Auth deletion removes the sole-member workspace in the same transaction'
);

select * from finish();
rollback;
