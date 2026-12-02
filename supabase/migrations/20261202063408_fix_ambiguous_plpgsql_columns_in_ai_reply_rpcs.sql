-- Migration: Fix ambiguous PL/pgSQL column/variable references in AI reply RPCs
--
-- 1. public.persist_ai_reply_messages: `returns table(id uuid, ...)` defines an
--    implicit OUT variable named `id`, which collided with unqualified `id` in
--    `perform 1 from public.organizations where id = p_expected_org_id for share;`
--    (SQLSTATE 42702).
-- 2. public.record_org_ai_usage: local variable `period_start` collided with
--    `on conflict (organization_id, period_start)` (SQLSTATE 42702).

begin;

create or replace function public.persist_ai_reply_messages(
  p_chat_id uuid,
  p_expected_org_id uuid,
  p_expected_user_id uuid,
  p_messages jsonb
)
returns table(id uuid, role text, content text, created_at timestamptz)
language plpgsql
security definer
set search_path = ''
as $$
declare
  chat_row public.chats%rowtype;
begin
  perform 1 from public.organizations o where o.id = p_expected_org_id for share;

  select *
  into chat_row
  from public.chats c
  where c.id = p_chat_id
    and c.organization_id = p_expected_org_id
    and c.user_id = p_expected_user_id
  for update;

  if not found then
    raise exception 'ChatNotFound' using errcode = 'P0002';
  end if;

  if chat_row.status = 'ARCHIVED' then
    raise exception 'SimulationArchived' using errcode = '42501';
  end if;

  if chat_row.status <> 'ACTIVE'
     or private.is_simulation_concluded(chat_row.status, chat_row.evaluation_outcome) then
    raise exception 'SimulationConcluded' using errcode = '42501';
  end if;

  perform 1 from public.organization_members om
  where om.organization_id = p_expected_org_id and om.user_id = p_expected_user_id
  for share;

  if not found then
    raise exception 'MembershipRevoked' using errcode = '42501';
  end if;

  if private.can_write_organization(p_expected_org_id, p_expected_user_id) is distinct from true then
    raise exception 'WorkspaceWriteDenied' using errcode = '42501';
  end if;

  if p_messages is null or jsonb_typeof(p_messages) <> 'array' then
    raise exception 'InvalidMessagesPayload' using errcode = '22023';
  end if;

  if jsonb_array_length(p_messages) = 0 then
    return;
  end if;

  return query
  insert into public.messages (
    chat_id,
    user_id,
    role,
    content,
    created_at,
    prompt_tokens,
    completion_tokens,
    total_tokens
  )
  select
    p_chat_id,
    p_expected_user_id,
    'assistant',
    elem->>'content',
    coalesce(nullif(elem->>'created_at', '')::timestamptz, now()),
    coalesce((elem->>'prompt_tokens')::integer, 0),
    coalesce((elem->>'completion_tokens')::integer, 0),
    coalesce((elem->>'total_tokens')::integer, 0)
  from jsonb_array_elements(p_messages) as elem
  returning
    public.messages.id,
    public.messages.role,
    public.messages.content,
    public.messages.created_at;
end;
$$;

revoke execute on function public.persist_ai_reply_messages(uuid, uuid, uuid, jsonb) from public, anon, authenticated;
grant execute on function public.persist_ai_reply_messages(uuid, uuid, uuid, jsonb) to service_role;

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
  v_period_start timestamptz;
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

  v_period_start := date_trunc('month', now() at time zone 'UTC') at time zone 'UTC';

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
    v_period_start,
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

commit;
