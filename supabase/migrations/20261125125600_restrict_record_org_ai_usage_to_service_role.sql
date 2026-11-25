-- Migration: Restrict public.record_org_ai_usage to service_role only
--
-- Previously, public.record_org_ai_usage was granted to `authenticated` so the
-- server could call it via the user-scoped Supabase client. Any authenticated
-- organization member could therefore invoke the RPC directly via PostgREST to
-- inflate `total_tokens` / `estimated_cost_usd` and exhaust the workspace's
-- monthly AI token ceiling.
--
-- Metering is strictly a server-side operation performed after Groq responds,
-- so only `service_role` may execute this function.

create or replace function public.record_org_ai_usage(
  target_org_id uuid,
  prompt_tokens bigint,
  completion_tokens bigint,
  total_tokens bigint,
  estimated_cost_usd numeric default 0
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  period_start timestamptz;
begin
  if target_org_id is null then
    raise exception 'target_org_id is required';
  end if;

  -- Reject negative counters so a buggy caller cannot wind the ledger backwards
  if prompt_tokens < 0 or completion_tokens < 0 or total_tokens < 0 or estimated_cost_usd < 0 then
    raise exception 'Invalid usage counters';
  end if;

  -- A single completion is a few thousand tokens. Anything larger is a bug or
  -- an attempt to exhaust the org's own ceiling, so refuse it outright.
  if prompt_tokens > 100000 or completion_tokens > 100000 or total_tokens > 100000 or estimated_cost_usd > 1000 then
    raise exception 'Usage counters exceed the per-call maximum';
  end if;

  period_start := date_trunc('month', now() at time zone 'UTC') at time zone 'UTC';

  insert into public.organization_ai_usage (
    organization_id,
    period_start,
    prompt_tokens,
    completion_tokens,
    total_tokens,
    estimated_cost_usd
  )
  values (
    target_org_id,
    period_start,
    prompt_tokens,
    completion_tokens,
    total_tokens,
    estimated_cost_usd
  )
  on conflict (organization_id, period_start) do update
  set prompt_tokens = public.organization_ai_usage.prompt_tokens + excluded.prompt_tokens,
      completion_tokens = public.organization_ai_usage.completion_tokens + excluded.completion_tokens,
      total_tokens = public.organization_ai_usage.total_tokens + excluded.total_tokens,
      estimated_cost_usd = public.organization_ai_usage.estimated_cost_usd + excluded.estimated_cost_usd,
      updated_at = now();
end;
$$;

revoke execute on function public.record_org_ai_usage(uuid, bigint, bigint, bigint, numeric) from public, anon, authenticated;
grant execute on function public.record_org_ai_usage(uuid, bigint, bigint, bigint, numeric) to service_role;
