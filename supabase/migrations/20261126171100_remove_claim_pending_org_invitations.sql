-- Migration: Remove auto-claim invitation RPC (claim_pending_org_invitations)
--
-- Auto-claiming invitations by email during login/signup bypassed invitation
-- expiration (`expires_at`) and allowed unconsented workspace enrollment.
-- Users must explicitly accept unexpired invitations via `/invite/[token]`
-- (`public.accept_organization_invitation`).

revoke execute on function public.claim_pending_org_invitations() from public, anon, authenticated;
drop function if exists public.claim_pending_org_invitations();
