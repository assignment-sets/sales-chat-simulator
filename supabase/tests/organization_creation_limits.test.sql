begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(6);

insert into auth.users (id, email, email_confirmed_at)
values ('94000000-0000-0000-0000-000000000001', 'workspace-creation@example.test', now());

set local role authenticated;
select set_config('request.jwt.claim.sub', '94000000-0000-0000-0000-000000000001', true);

select is(public.ensure_default_organization('Initial workspace'), true, 'Provisioning creates an initial workspace');
select is(public.ensure_default_organization('Duplicate default'), false, 'Provisioning reuses existing membership');
select is((select count(*) from public.organization_members), 1::bigint, 'Only one default workspace exists');

select throws_ok(
  $$delete from public.organizations where name = 'Initial workspace'$$,
  '42501', 'SoleWorkspace: The only workspace cannot be deleted.',
  'The last workspace is protected through the database'
);

select lives_ok(
  $$select public.create_organization_with_owner('Additional workspace', 'creation-limit-additional')$$,
  'The owner can create another workspace within the limit'
);
delete from public.organizations where name = 'Additional workspace';

select throws_ok(
  $$select public.create_organization_with_owner('Third workspace', 'creation-limit-third')$$,
  'P0001', 'OrganizationCreationRateLimit: Workspace creation limit reached.',
  'Deleting a workspace does not reset the creation allowance'
);

select * from finish();
rollback;
