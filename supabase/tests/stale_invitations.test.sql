-- Local pgTAP regression for stale invitation authorization; fixtures roll back.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select no_plan();

insert into auth.users (id, email, email_confirmed_at) values
  ('61000000-0000-0000-0000-000000000001', 'owner-step6@example.test', now()),
  ('61000000-0000-0000-0000-000000000002', 'fresh-step6@example.test', now()),
  ('61000000-0000-0000-0000-000000000003', 'add-step6@example.test', now()),
  ('61000000-0000-0000-0000-000000000004', 'demote-step6@example.test', now()),
  ('61000000-0000-0000-0000-000000000005', 'remove-step6@example.test', now()),
  ('61000000-0000-0000-0000-000000000006', 'leave-step6@example.test', now()),
  ('61000000-0000-0000-0000-000000000007', 'existing-step6@example.test', now()),
  ('61000000-0000-0000-0000-000000000008', 'claim-step6@example.test', now()),
  ('61000000-0000-0000-0000-000000000009', 'other-step6@example.test', now());
insert into public.organizations (id, name, slug, created_by, plan_tier) values
  ('62000000-0000-0000-0000-000000000001', 'Step 6 primary', 'step6-primary-test', '61000000-0000-0000-0000-000000000001', 'scale'),
  ('62000000-0000-0000-0000-000000000002', 'Step 6 other', 'step6-other-test', '61000000-0000-0000-0000-000000000001', 'scale');
insert into public.organization_members (organization_id, user_id, role) values
  ('62000000-0000-0000-0000-000000000001', '61000000-0000-0000-0000-000000000001', 'owner'),
  ('62000000-0000-0000-0000-000000000002', '61000000-0000-0000-0000-000000000001', 'owner'),
  ('62000000-0000-0000-0000-000000000001', '61000000-0000-0000-0000-000000000004', 'admin'),
  ('62000000-0000-0000-0000-000000000001', '61000000-0000-0000-0000-000000000005', 'member'),
  ('62000000-0000-0000-0000-000000000001', '61000000-0000-0000-0000-000000000006', 'member'),
  ('62000000-0000-0000-0000-000000000001', '61000000-0000-0000-0000-000000000007', 'member'),
  ('62000000-0000-0000-0000-000000000001', '61000000-0000-0000-0000-000000000008', 'member');

insert into public.organization_invitations (organization_id, email, role, token, expires_at) values
  ('62000000-0000-0000-0000-000000000001', 'fresh-step6@example.test', 'admin', 'step6-fresh', now() + interval '1 day'),
  ('62000000-0000-0000-0000-000000000001', 'add-step6@example.test', 'admin', 'step6-add', now() + interval '1 day'),
  ('62000000-0000-0000-0000-000000000002', 'add-step6@example.test', 'admin', 'step6-add-other-org', now() + interval '1 day'),
  ('62000000-0000-0000-0000-000000000001', '  DEMOTE-STEP6@EXAMPLE.TEST  ', 'admin', 'step6-demote', now() + interval '1 day'),
  ('62000000-0000-0000-0000-000000000001', 'remove-step6@example.test', 'admin', 'step6-remove', now() + interval '1 day'),
  ('62000000-0000-0000-0000-000000000001', 'leave-step6@example.test', 'admin', 'step6-leave', now() + interval '1 day'),
  ('62000000-0000-0000-0000-000000000001', 'existing-step6@example.test', 'admin', 'step6-existing', now() + interval '1 day'),
  ('62000000-0000-0000-0000-000000000001', 'claim-step6@example.test', 'admin', 'step6-claim', now() + interval '1 day'),
  ('62000000-0000-0000-0000-000000000001', 'other-step6@example.test', 'member', 'step6-other-person', now() + interval '1 day'),
  ('62000000-0000-0000-0000-000000000002', 'fresh-step6@example.test', 'member', 'step6-expired', now() - interval '1 day');

select set_config('request.jwt.claims', '{}', true);
set local role authenticated;
select set_config('request.jwt.claim.sub', '61000000-0000-0000-0000-000000000002', true);
select is(public.accept_organization_invitation('step6-fresh')->>'role', 'admin', 'Fresh invitation grants its intended role');
select throws_ok($$select public.accept_organization_invitation('step6-fresh')$$, 'P0001', 'Invitation not found', 'Accepted invitation cannot be replayed');
select throws_ok($$select public.accept_organization_invitation('step6-expired')$$, 'P0001', 'Invitation has expired', 'Explicit acceptance still rejects expired invitations');
select throws_ok($$select public.accept_organization_invitation('step6-other-person')$$, 'P0001', 'This invitation was issued for other-step6@example.test, but you are signed in as fresh-step6@example.test', 'Explicit acceptance still rejects a different email');
reset role;
select is((select count(*) from public.organization_invitations where token = 'step6-fresh'), 0::bigint, 'Successful acceptance consumes its invitation');
select is((select role from public.organization_members where organization_id = '62000000-0000-0000-0000-000000000001' and user_id = '61000000-0000-0000-0000-000000000002'), 'admin', 'Fresh acceptance persists membership');
select is((select count(*) from public.organization_invitations where token in ('step6-expired', 'step6-other-person')), 2::bigint, 'Rejected expiry and email checks do not consume invitations');

-- Re-inviting a non-member with a matching normalized email rotates the pending invitation token.
set local role authenticated;
select set_config('request.jwt.claim.sub', '61000000-0000-0000-0000-000000000001', true);
with invite_res as (
  select public.invite_or_add_org_member('62000000-0000-0000-0000-000000000001', '  ADD-STEP6@EXAMPLE.TEST  ', 'member') as payload
)
select
  is(payload->>'status', 'invited', 'Inviting a non-member returns pending invitation status'),
  set_config('test.add_token', payload->>'token', true)
from invite_res;
reset role;
select is((select count(*) from public.organization_invitations where token = 'step6-add'), 0::bigint, 'Re-invite replaces old token with normalized email match');
select is((select count(*) from public.organization_invitations where token in ('step6-add-other-org', 'step6-other-person')), 2::bigint, 'Token rotation preserves a different organization and email');
set local role authenticated;
select set_config('request.jwt.claim.sub', '61000000-0000-0000-0000-000000000003', true);
select throws_ok($$select public.accept_organization_invitation('step6-add')$$, 'P0001', 'Invitation not found', 'User cannot accept replaced invitation token');
select is(public.accept_organization_invitation(current_setting('test.add_token'))->>'role', 'member', 'User can explicitly accept rotated invitation token');
reset role;
select is((select role from public.organization_members where organization_id = '62000000-0000-0000-0000-000000000001' and user_id = '61000000-0000-0000-0000-000000000003'), 'member', 'Accepted rotated token grants intended role');

-- Owner demotion and removal use ordinary table writes, as the API does.
set local role authenticated;
select set_config('request.jwt.claim.sub', '61000000-0000-0000-0000-000000000001', true);
update public.organization_members set role = 'member' where organization_id = '62000000-0000-0000-0000-000000000001' and user_id = '61000000-0000-0000-0000-000000000004';
delete from public.organization_members where organization_id = '62000000-0000-0000-0000-000000000001' and user_id = '61000000-0000-0000-0000-000000000005';
reset role;
select is((select count(*) from public.organization_invitations where token in ('step6-demote', 'step6-remove')), 0::bigint, 'Demotion and removal revoke pending invitations');
set local role authenticated;
select set_config('request.jwt.claim.sub', '61000000-0000-0000-0000-000000000004', true);
select throws_ok($$select public.accept_organization_invitation('step6-demote')$$, 'P0001', 'Invitation not found', 'Demoted member cannot restore admin from an old token');
select set_config('request.jwt.claim.sub', '61000000-0000-0000-0000-000000000005', true);
select throws_ok($$select public.accept_organization_invitation('step6-remove')$$, 'P0001', 'Invitation not found', 'Removed member cannot rejoin from an old token');
reset role;
select is((select count(*) from public.organization_members where organization_id = '62000000-0000-0000-0000-000000000001' and user_id = '61000000-0000-0000-0000-000000000005'), 0::bigint, 'Removed member stays removed');
select is((select role from public.organization_members where organization_id = '62000000-0000-0000-0000-000000000001' and user_id = '61000000-0000-0000-0000-000000000004'), 'member', 'Demotion remains authoritative');

set local role authenticated;
select set_config('request.jwt.claim.sub', '61000000-0000-0000-0000-000000000006', true);
delete from public.organization_members where organization_id = '62000000-0000-0000-0000-000000000001' and user_id = '61000000-0000-0000-0000-000000000006';
reset role;
select is((select count(*) from public.organization_invitations where token = 'step6-leave'), 0::bigint, 'Self-leave also revokes pending invitations');

-- Defense against a stale invitation created after the member already exists.
set local role authenticated;
select set_config('request.jwt.claim.sub', '61000000-0000-0000-0000-000000000007', true);
select throws_ok($$select public.accept_organization_invitation('step6-existing')$$, 'P0001', 'INVITATION_ALREADY_MEMBER', 'Existing members receive a stable rejection');
reset role;
select is((select role from public.organization_members where organization_id = '62000000-0000-0000-0000-000000000001' and user_id = '61000000-0000-0000-0000-000000000007'), 'member', 'Explicit acceptance never overwrites an existing role');

-- Inviting an already-active member is rejected rather than overwriting or silently enrolling.
set local role authenticated;
select set_config('request.jwt.claim.sub', '61000000-0000-0000-0000-000000000001', true);
select throws_ok($$select public.invite_or_add_org_member('62000000-0000-0000-0000-000000000001', 'claim-step6@example.test', 'member')$$, '23505', null, 'Inviting an already-active member fails with AlreadyMember');
reset role;
select is((select count(*) from public.organization_invitations where token = 'step6-claim'), 1::bigint, 'Failed re-invite does not alter unrelated state unexpectedly');

-- Direct membership INSERT (via privileged flow) revokes pending invitations, and consented invite in other org still works.
insert into public.organization_members (organization_id, user_id, role)
values ('62000000-0000-0000-0000-000000000001', '61000000-0000-0000-0000-000000000009', 'member');
select is((select count(*) from public.organization_invitations where token = 'step6-other-person'), 0::bigint, 'Direct membership INSERT revokes pending invitations');
set local role authenticated;
select set_config('request.jwt.claim.sub', '61000000-0000-0000-0000-000000000003', true);
select is(public.accept_organization_invitation('step6-add-other-org')->>'role', 'admin', 'Explicit acceptance still grants invitation role in another workspace');
reset role;
select is((select role from public.organization_members where organization_id = '62000000-0000-0000-0000-000000000002' and user_id = '61000000-0000-0000-0000-000000000003'), 'admin', 'Explicit acceptance grants the fresh invitation role');
select is((select count(*) from public.organization_invitations where token = 'step6-add-other-org'), 0::bigint, 'Explicit acceptance consumes its invitation');

select is(to_regprocedure('public.claim_pending_org_invitations()'), null, 'Auto-claim RPC has been removed');
select ok(not has_function_privilege('anon', 'public.accept_organization_invitation(text)', 'execute'), 'Anonymous callers cannot execute acceptance');
select ok(not has_function_privilege('anon', 'private.revoke_member_invitations()', 'execute'), 'Anonymous callers cannot invoke privileged cleanup directly');
select ok(not has_function_privilege('authenticated', 'private.revoke_member_invitations()', 'execute'), 'Authenticated callers cannot invoke privileged cleanup directly');
select ok(has_function_privilege('authenticated', 'public.accept_organization_invitation(text)', 'execute'), 'Authenticated callers retain guarded invitation acceptance');

set local role authenticated;
select set_config('request.jwt.claim.sub', '61000000-0000-0000-0000-000000000001', true);
select is(
  public.get_org_seat_count('62000000-0000-0000-0000-000000000002'),
  2::bigint, 'Expired invitations no longer reserve a seat'
);
reset role;
update public.organizations set plan_tier = 'solo' where id = '62000000-0000-0000-0000-000000000002';

set local role authenticated;
select set_config('request.jwt.claim.sub', '61000000-0000-0000-0000-000000000001', true);
select throws_ok(
  $$select public.resend_organization_invitation(
      '62000000-0000-0000-0000-000000000002',
      (select id from public.organization_invitations where token = 'step6-expired')
    )$$,
  'P0001', null, 'Resending an expired invitation requires a new available seat'
);

select * from finish(true);
rollback;
