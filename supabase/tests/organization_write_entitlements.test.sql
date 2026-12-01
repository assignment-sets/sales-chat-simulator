begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(7);

insert into auth.users (id, email, email_confirmed_at) values
  ('91000000-0000-0000-0000-000000000001', 'write-seat-owner@example.test', now()),
  ('91000000-0000-0000-0000-000000000002', 'write-seat-member@example.test', now());

insert into public.organizations (id, name, slug, created_by, plan_tier)
values ('92000000-0000-0000-0000-000000000001', 'Write seat workspace', 'write-seat-workspace',
  '91000000-0000-0000-0000-000000000001', 'team');

insert into public.organization_members (organization_id, user_id, role) values
  ('92000000-0000-0000-0000-000000000001', '91000000-0000-0000-0000-000000000001', 'owner'),
  ('92000000-0000-0000-0000-000000000001', '91000000-0000-0000-0000-000000000002', 'member');

insert into public.chats (id, organization_id, user_id, product_name, product_description)
values ('93000000-0000-0000-0000-000000000001', '92000000-0000-0000-0000-000000000001',
  '91000000-0000-0000-0000-000000000002', 'Seat test', 'Historical member chat');

update public.organizations set plan_tier = 'solo'
where id = '92000000-0000-0000-0000-000000000001';

set local role authenticated;
select set_config('request.jwt.claim.sub', '91000000-0000-0000-0000-000000000002', true);

select is(
  public.can_write_organization('92000000-0000-0000-0000-000000000001'), false,
  'The excess seat is read-only after downgrade'
);
select is(
  (select count(*) from public.chats where id = '93000000-0000-0000-0000-000000000001'), 1::bigint,
  'The downgraded member can read their historical simulation'
);
select throws_ok(
  $$select public.create_chat_with_quota('92000000-0000-0000-0000-000000000001', 'Seat test', 'New simulation')$$,
  '42501', 'WorkspaceWriteDenied: You do not have write access to this workspace.',
  'The simulation RPC enforces the writable seat'
);
select throws_ok(
  $$insert into public.messages (chat_id, user_id, role, content)
    values ('93000000-0000-0000-0000-000000000001', '91000000-0000-0000-0000-000000000002', 'user', 'New message')$$,
  '42501', 'WorkspaceWriteDenied: You do not have write access to this workspace.',
  'A downgraded member cannot continue a historical simulation'
);
with updated as (
  update public.chats set product_name = 'Changed' where id = '93000000-0000-0000-0000-000000000001'
  returning id
)
select is((select count(*) from updated), 0::bigint, 'The downgraded member cannot edit their simulation');

select set_config('request.jwt.claim.sub', '91000000-0000-0000-0000-000000000001', true);
select lives_ok(
  $$select public.create_chat_with_quota('92000000-0000-0000-0000-000000000001', 'Seat test', 'Owner simulation')$$,
  'The owner retains the writable seat'
);

reset role;
update public.organizations set plan_tier = 'team'
where id = '92000000-0000-0000-0000-000000000001';

set local role authenticated;
select set_config('request.jwt.claim.sub', '91000000-0000-0000-0000-000000000002', true);
select lives_ok(
  $$select public.create_chat_with_quota('92000000-0000-0000-0000-000000000001', 'Seat test', 'New simulation')$$,
  'An upgrade restores the member seat'
);

select * from finish();
rollback;
