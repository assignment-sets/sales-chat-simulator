-- Real Postgres pgTAP regression for quotas, billing/column immutability, concluded simulation locks, and RPC permissions.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select no_plan();

insert into auth.users (id, email, email_confirmed_at) values
  ('81000000-0000-0000-0000-000000000001', 'step8-owner@example.test', now()),
  ('81000000-0000-0000-0000-000000000002', 'step8-member@example.test', now());

-- 1. Starter org (1 seat limit, already occupied by owner) vs Team org (10 seat limit).
insert into public.organizations (id, name, slug, created_by, plan_tier) values
  ('82000000-0000-0000-0000-000000000001', 'Step 8 Starter', 'step8-starter-test', '81000000-0000-0000-0000-000000000001', 'starter'),
  ('82000000-0000-0000-0000-000000000002', 'Step 8 Team', 'step8-team-test', '81000000-0000-0000-0000-000000000001', 'team');

insert into public.organization_members (organization_id, user_id, role) values
  ('82000000-0000-0000-0000-000000000001', '81000000-0000-0000-0000-000000000001', 'owner'),
  ('82000000-0000-0000-0000-000000000002', '81000000-0000-0000-0000-000000000001', 'owner');

-- Concluded simulation fixture (created as postgres)
insert into public.chats (id, organization_id, user_id, product_name, product_description, status, evaluation_outcome, score) values
  ('83000000-0000-0000-0000-000000000001', '82000000-0000-0000-0000-000000000002', '81000000-0000-0000-0000-000000000001', 'Closed Deal', 'Concluded fixture', 'WON', 'deal_won', 92);

reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub', '81000000-0000-0000-0000-000000000001', true);

-- Team seat quota enforcement
select throws_ok(
  $$select public.invite_or_add_org_member('82000000-0000-0000-0000-000000000001', 'overflow-starter@example.test', 'member')$$,
  'P0001',
  'QuotaExceeded: Team seat limit reached (1/1 on starter plan). Upgrade your workspace to invite more teammates.',
  'Starter plan blocks inviting a second seat'
);

-- Fill Team org up to 10 total seats (1 owner + 9 pending invitations)
select lives_ok(
  format($$select public.invite_or_add_org_member('82000000-0000-0000-0000-000000000002', 'seat-%s@example.test', 'member')$$, i),
  format('Team plan allows seat %s of 10', i + 1)
)
from generate_series(1, 9) as s(i);

select throws_ok(
  $$select public.invite_or_add_org_member('82000000-0000-0000-0000-000000000002', 'seat-10@example.test', 'member')$$,
  'P0001',
  'QuotaExceeded: Team seat limit reached (10/10 on team plan). Upgrade your workspace to invite more teammates.',
  'Team plan blocks 11th combined seat'
);

-- Organization billing & immutability triggers
select throws_ok(
  $$update public.organizations set plan_tier = 'scale' where id = '82000000-0000-0000-0000-000000000001'$$,
  '42501',
  null,
  'Owner cannot self-upgrade plan_tier directly'
);
select throws_ok(
  $$update public.organizations set dodo_customer_id = 'cus_tamper' where id = '82000000-0000-0000-0000-000000000001'$$,
  '42501',
  null,
  'Owner cannot modify dodo_customer_id directly'
);
select throws_ok(
  $$update public.organizations set dodo_subscription_id = 'sub_tamper' where id = '82000000-0000-0000-0000-000000000001'$$,
  '42501',
  null,
  'Owner cannot modify dodo_subscription_id directly'
);
select throws_ok(
  $$update public.organizations set created_by = '81000000-0000-0000-0000-000000000002' where id = '82000000-0000-0000-0000-000000000001'$$,
  '42501',
  null,
  'Owner cannot tamper with organizations.created_by'
);
select throws_ok(
  $$update public.organizations set created_at = now() - interval '30 days' where id = '82000000-0000-0000-0000-000000000001'$$,
  '42501',
  null,
  'Owner cannot tamper with organizations.created_at'
);
select throws_ok(
  $$insert into public.organizations (name, slug, created_by, plan_tier) values ('Paid Direct', 'paid-direct-test', '81000000-0000-0000-0000-000000000001', 'team')$$,
  '42501',
  null,
  'Authenticated caller cannot directly insert a paid plan_tier organization'
);

-- Concluded simulation locks
select throws_ok(
  $$update public.chats set status = 'IN_PROGRESS' where id = '83000000-0000-0000-0000-000000000001'$$,
  '42501',
  null,
  'Concluded WON simulation cannot be reopened'
);
select throws_ok(
  $$update public.chats set score = 100 where id = '83000000-0000-0000-0000-000000000001'$$,
  '42501',
  null,
  'Concluded simulation score cannot be overwritten'
);
select throws_ok(
  $$insert into public.messages (chat_id, user_id, role, content) values ('83000000-0000-0000-0000-000000000001', '81000000-0000-0000-0000-000000000001', 'user', 'Late message')$$,
  '42501',
  null,
  'Concluded simulation rejects new messages'
);

reset role;

-- Privileged service_role-only RPC locks
select ok(not has_function_privilege('anon', 'public.get_invitation_by_token(text)', 'execute'), 'Anonymous callers cannot execute get_invitation_by_token');
select ok(not has_function_privilege('authenticated', 'public.get_invitation_by_token(text)', 'execute'), 'Authenticated callers cannot execute get_invitation_by_token');
select ok(has_function_privilege('service_role', 'public.get_invitation_by_token(text)', 'execute'), 'service_role can execute get_invitation_by_token');

select ok(not has_function_privilege('anon', 'public.record_org_ai_usage(uuid, bigint, bigint, bigint, numeric)', 'execute'), 'Anonymous callers cannot execute record_org_ai_usage');
select ok(not has_function_privilege('authenticated', 'public.record_org_ai_usage(uuid, bigint, bigint, bigint, numeric)', 'execute'), 'Authenticated callers cannot execute record_org_ai_usage');
select ok(has_function_privilege('service_role', 'public.record_org_ai_usage(uuid, bigint, bigint, bigint, numeric)', 'execute'), 'service_role can execute record_org_ai_usage');

-- Text length constraints on chats and messages
insert into public.chats (id, organization_id, user_id, product_name, product_description, status)
values ('83000000-0000-0000-0000-000000000002', '82000000-0000-0000-0000-000000000001', '81000000-0000-0000-0000-000000000001', 'Active Length Test', 'Active Desc', 'ACTIVE');

select throws_ok(
  $$insert into public.chats (organization_id, user_id, product_name, product_description) values ('82000000-0000-0000-0000-000000000001', '81000000-0000-0000-0000-000000000001', repeat('a', 121), 'Valid desc')$$,
  '23514',
  null,
  'chats.product_name longer than 120 characters is rejected'
);
select throws_ok(
  $$insert into public.chats (organization_id, user_id, product_name, product_description) values ('82000000-0000-0000-0000-000000000001', '81000000-0000-0000-0000-000000000001', 'Valid name', repeat('b', 2001))$$,
  '23514',
  null,
  'chats.product_description longer than 2000 characters is rejected'
);
select throws_ok(
  $$insert into public.messages (chat_id, user_id, role, content) values ('83000000-0000-0000-0000-000000000002', '81000000-0000-0000-0000-000000000001', 'user', repeat('c', 2001))$$,
  '23514',
  null,
  'user messages.content longer than 2000 characters is rejected'
);

-- Column-level SELECT restriction on organizations billing identifiers
select ok(not has_column_privilege('authenticated', 'public.organizations', 'dodo_customer_id', 'SELECT'), 'authenticated cannot SELECT organizations.dodo_customer_id');
select ok(not has_column_privilege('authenticated', 'public.organizations', 'dodo_subscription_id', 'SELECT'), 'authenticated cannot SELECT organizations.dodo_subscription_id');
select ok(has_column_privilege('authenticated', 'public.organizations', 'plan_tier', 'SELECT'), 'authenticated can still SELECT organizations.plan_tier');

-- Default privileges for postgres in public schema are locked down
select is(
  (
    select count(*)
    from pg_default_acl d
    join pg_namespace n on n.oid = d.defaclnamespace
    where n.nspname = 'public'
      and pg_get_userbyid(d.defaclrole) = 'postgres'
      and exists (
        select 1 from unnest(d.defaclacl) as acl
        where acl::text like 'anon=%' or acl::text like 'authenticated=%'
      )
  ),
  0::bigint,
  'postgres default privileges in public schema do not grant anon or authenticated access'
);

select * from finish(true);
rollback;
