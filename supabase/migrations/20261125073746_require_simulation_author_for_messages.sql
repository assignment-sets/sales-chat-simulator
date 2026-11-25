alter policy "Org members can insert messages"
  on public.messages
  with check (
    user_id = (select auth.uid())
    and exists (
      select 1
      from public.chats c
      where c.id = messages.chat_id
        and c.user_id = (select auth.uid())
        and private.is_org_member(c.organization_id, (select auth.uid()))
    )
  );
