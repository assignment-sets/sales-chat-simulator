-- Local pgTAP regression for stale invitation authorization; fixtures roll back.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select no_plan();

insert into auth.users (id, email) values
  ('61000000-0000-0000-0000-000000000001', 'owner-step6@example.test'),
  ('61000000-0000-0000-0000-000000000002', 'fresh-step6@example.test'),
  ('61000000-0000-0000-0000-000000000003', 'add-step6@example.test'),
  ('61000000-0000-0000-0000-000000000004', 'demote-step6@example.test'),
  ('61000000-0000-0000-0000-000000000005', 'remove-step6@example.test'),
  ('61000000-0000-0000-0000-000000000006', 'leave-step6@example.test'),
  ('61000000-0000-0000-0000-000000000007', 'existing-step6@example.test'),
  ('61000000-0000-0000-0000-000000000008', 'claim-step6@example.test'),
  ('61000000-0000-0000-0000-000000000009', 'other-step6@example.test');
insert into public.organizations (id, name, slug, created_by, plan_tier) values
  ('62000000-0000-0000-0000-000000000001', 'Step 6 primary', 'step6-primary-test', '61000000-0000-0000-0000-000000000001', 'team'),
  ('62000000-0000-0000-0000-000000000002', 'Step 6 other', 'step6-other-test', '61000000-0000-0000-0000-000000000001', 'team');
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
  ('62000000-0000-0000-0000-000000000001', '  ADD-STEP6@EXAMPLE.TEST  ', 'admin', 'step6-add', now() + interval '1 day'),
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

-- Registered-user direct enrollment must supersede an older admin invitation.
set local role authenticated;
select set_config('request.jwt.claim.sub', '61000000-0000-0000-0000-000000000001', true);
select is(public.invite_or_add_org_member('62000000-0000-0000-0000-000000000001', 'add-step6@example.test', 'member')->>'status', 'added', 'Direct add still enrolls registered users');
reset role;
select is((select count(*) from public.organization_invitations where token = 'step6-add'), 0::bigint, 'Direct addition revokes normalized matching stale invitations');
select is((select count(*) from public.organization_invitations where token in ('step6-add-other-org', 'step6-other-person')), 2::bigint, 'Revocation preserves a different organization and email');
set local role authenticated;
select set_config('request.jwt.claim.sub', '61000000-0000-0000-0000-000000000003', true);
select throws_ok($$select public.accept_organization_invitation('step6-add')$$, 'P0001', 'Invitation not found', 'Direct-added member cannot reuse an older token');
reset role;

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
select lives_ok($$select public.claim_pending_org_invitations()$$, 'Removed member can still run the normal login claim flow');
reset role;
select is((select count(*) from public.organization_members where organization_id = '62000000-0000-0000-0000-000000000001' and user_id = '61000000-0000-0000-0000-000000000005'), 0::bigint, 'Automatic claim cannot restore removed membership');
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

set local role authenticated;
select set_config('request.jwt.claim.sub', '61000000-0000-0000-0000-000000000008', true);
select lives_ok($$select public.claim_pending_org_invitations()$$, 'Automatic claim tolerates an existing member');
reset role;
select is((select role from public.organization_members where organization_id = '62000000-0000-0000-0000-000000000001' and user_id = '61000000-0000-0000-0000-000000000008'), 'member', 'Automatic claim preserves the current role');
select is((select count(*) from public.organization_invitations where token = 'step6-claim'), 0::bigint, 'Automatic claim consumes stale invitations for an existing member');

-- A repeated direct add is still an explicit membership decision, even if the role is unchanged.
insert into public.organization_invitations (organization_id, email, role, token, expires_at)
values ('62000000-0000-0000-0000-000000000001', 'claim-step6@example.test', 'admin', 'step6-readd', now() + interval '1 day');
set local role authenticated;
select set_config('request.jwt.claim.sub', '61000000-0000-0000-0000-000000000001', true);
select lives_ok($$select public.invite_or_add_org_member('62000000-0000-0000-0000-000000000001', 'claim-step6@example.test', 'member')$$, 'Direct re-add with unchanged role remains supported');
reset role;
select is((select count(*) from public.organization_invitations where token = 'step6-readd'), 0::bigint, 'Direct re-add with unchanged role also revokes stale invitations');

-- The invariant also applies to direct writes and fresh automatic claiming.
insert into public.organization_members (organization_id, user_id, role)
values ('62000000-0000-0000-0000-000000000001', '61000000-0000-0000-0000-000000000009', 'member');
select is((select count(*) from public.organization_invitations where token = 'step6-other-person'), 0::bigint, 'Direct membership INSERT revokes pending invitations');
set local role authenticated;
select set_config('request.jwt.claim.sub', '61000000-0000-0000-0000-000000000003', true);
select lives_ok($$select public.claim_pending_org_invitations()$$, 'Automatic claim still accepts a fresh invitation in another workspace');
reset role;
select is((select role from public.organization_members where organization_id = '62000000-0000-0000-0000-000000000002' and user_id = '61000000-0000-0000-0000-000000000003'), 'admin', 'Automatic claim grants the fresh invitation role');
select is((select count(*) from public.organization_invitations where token = 'step6-add-other-org'), 0::bigint, 'Fresh automatic claim consumes its invitation');

select ok(not has_function_privilege('anon', 'public.accept_organization_invitation(text)', 'execute'), 'Anonymous callers cannot execute acceptance');
select ok(not has_function_privilege('anon', 'public.claim_pending_org_invitations()', 'execute'), 'Anonymous callers cannot execute automatic claim');
select ok(not has_function_privilege('anon', 'private.revoke_member_invitations()', 'execute'), 'Anonymous callers cannot invoke privileged cleanup directly');
select ok(not has_function_privilege('authenticated', 'private.revoke_member_invitations()', 'execute'), 'Authenticated callers cannot invoke privileged cleanup directly');
select ok(has_function_privilege('authenticated', 'public.accept_organization_invitation(text)', 'execute'), 'Authenticated callers retain guarded invitation acceptance');
select ok(has_function_privilege('authenticated', 'public.claim_pending_org_invitations()', 'execute'), 'Authenticated callers retain guarded automatic claim');

select * from finish();
rollback;
