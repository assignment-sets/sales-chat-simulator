-- Migration: Lock down public.organization_invitations RLS policies
--
-- 1. Removes direct PostgREST INSERT, UPDATE, and FOR ALL policies on
--    public.organization_invitations so all invitation creations and resends
--    must go through SECURITY DEFINER RPCs (invite_or_add_org_member,
--    resend_organization_invitation).
-- 2. Splits SELECT visibility so owners can view all invitations while admins
--    can only view member-role invitations (preventing admin visibility into
--    owner-issued admin invitations and tokens).
-- 3. Restricts DELETE to owners for all invitations alongside the existing
--    "Admins can remove member invitations" policy.

begin;

drop policy if exists "Owners can manage invitations" on public.organization_invitations;
drop policy if exists "Admins can insert member invitations" on public.organization_invitations;
drop policy if exists "Admins can update member invitations" on public.organization_invitations;
drop policy if exists "Owners and admins can view invitations" on public.organization_invitations;

create policy "Owners can view all invitations"
  on public.organization_invitations for select
  to authenticated
  using (
    private.get_user_org_role(organization_id, (select auth.uid())) = 'owner'
  );

create policy "Admins can view member invitations"
  on public.organization_invitations for select
  to authenticated
  using (
    private.get_user_org_role(organization_id, (select auth.uid())) = 'admin'
    and role = 'member'
  );

create policy "Owners can remove invitations"
  on public.organization_invitations for delete
  to authenticated
  using (
    private.get_user_org_role(organization_id, (select auth.uid())) = 'owner'
  );

commit;
