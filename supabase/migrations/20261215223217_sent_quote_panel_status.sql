-- Panel-only status, independent of legacy mail/WhatsApp/contract state.
alter table public.fe_quote_followups
  add column panel_status text check (panel_status in ('ENVIADO','CONFIRMADO','CANCELADO')),
  add column panel_status_changed_at timestamptz,
  add constraint fe_quote_followups_panel_status_pair check ((panel_status is null) = (panel_status_changed_at is null));
alter table public.commercial_document_requests
  add column panel_status text check (panel_status in ('ENVIADO','CONFIRMADO','CANCELADO')),
  add column panel_status_changed_at timestamptz,
  add constraint commercial_requests_panel_status_pair check ((panel_status is null) = (panel_status_changed_at is null));

-- Existing authenticated staff can update ordinary drafts, not sealed Canva imports
-- or the new status columns. The narrow, role-checked RPC is the only web writer.
create function app_private.guard_sent_quote_panel_status() returns trigger
  language plpgsql security invoker set search_path = ''
as $guard$
begin
  if current_user in ('authenticated','anon') then
    if tg_op <> 'DELETE' then
      if new.panel_status is not null or new.panel_status_changed_at is not null
        or (new.kind = 'presupuesto' and left(new.request_notes,26) = 'FE_MANUAL_CANVA_IMPORT_V1 ') then
        raise exception 'Restricted commercial record' using errcode = '42501';
      end if;
    end if;
    if tg_op <> 'INSERT' then
      if old.panel_status is not null or old.panel_status_changed_at is not null
        or (old.kind = 'presupuesto' and left(old.request_notes,26) = 'FE_MANUAL_CANVA_IMPORT_V1 ') then
        raise exception 'Restricted commercial record' using errcode = '42501';
      end if;
    end if;
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$guard$;
revoke all on function app_private.guard_sent_quote_panel_status() from public, anon, authenticated;
create trigger fe_new_panel_status_guard before insert or update or delete
on public.commercial_document_requests for each row execute function app_private.guard_sent_quote_panel_status();

create function app_private.set_sent_quote_panel_status(
  p_source text, p_key text, p_expected_at timestamptz, p_next text
) returns table(panel_status text, panel_status_changed_at timestamptz)
  language plpgsql security definer set search_path = ''
as $mutate$
declare
  v_id uuid;
  v_number text;
  v_note text;
  v_meta jsonb;
  v_now timestamptz := clock_timestamp();
begin
  if auth.uid() is null or not app_private.is_staff() then
    raise exception 'Commercial staff only' using errcode = '42501';
  end if;
  if p_source is null or p_source not in ('followup','canva') or p_next is null
     or p_next not in ('ENVIADO','CONFIRMADO','CANCELADO')
     or p_key is null or char_length(p_key) not between 4 and 90 then
    raise exception 'Invalid quote status request' using errcode = '22023';
  end if;
  if p_source = 'followup' then
    return query
    update public.fe_quote_followups as q
       set panel_status=p_next, panel_status_changed_at=greatest(v_now,q.panel_status_changed_at+interval '1 microsecond')
     where q.source_key=p_key and q.commercial_status='ENVIADO'
       and not q.is_test and q.contract_requested_at is null
       and q.panel_status_changed_at is not distinct from p_expected_at
       and not exists (
         select 1 from public.fe_quote_followups as newer
         where not newer.is_test and ltrim(newer.quote_number,'0')=ltrim(q.quote_number,'0')
           and newer.revision>q.revision)
    returning q.panel_status,q.panel_status_changed_at;
    return;
  end if;
  if p_key !~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' then
    raise exception 'Invalid Canva quote key' using errcode = '22023';
  end if;
  v_id := p_key::uuid;
  select split_part(d.request_notes,E'\n',1) into v_note
    from public.commercial_document_requests as d
   where d.id=v_id and d.kind='presupuesto' and d.status='Enviado manualmente'
     and left(d.request_notes,26)='FE_MANUAL_CANVA_IMPORT_V1 '
     and position(E'\nFE_MANUAL_CANVA_IMPORT_V1 ' in d.request_notes)=0
   for update;
  if not found then return; end if;
  begin
    v_meta := substring(v_note from 27)::jsonb;
  exception when invalid_text_representation then return;
  end;
  v_number := v_meta->>'number';
  if v_meta->>'source' is distinct from 'owner_number_order'
    or v_number is null or v_number !~ '^[0-9]{4,9}$' or v_number::integer<1000
    or coalesce(v_meta->>'canva_id','') !~ '^DA[A-Za-z0-9_-]{9,29}$'
    or coalesce(v_meta->>'canva_created_at','') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}([.][0-9]{1,3})?Z$'
    or exists (
      select 1 from public.fe_quote_followups as q
       where not q.is_test and ltrim(q.quote_number,'0')=ltrim(v_number,'0')
    ) then return; end if;
  return query
  update public.commercial_document_requests as d
     set panel_status=p_next, panel_status_changed_at=greatest(v_now,d.panel_status_changed_at+interval '1 microsecond')
   where d.id=v_id and d.panel_status_changed_at is not distinct from p_expected_at
  returning d.panel_status,d.panel_status_changed_at;
end;
$mutate$;
revoke all on function app_private.set_sent_quote_panel_status(text,text,timestamptz,text) from public, anon, authenticated;
grant execute on function app_private.set_sent_quote_panel_status(text,text,timestamptz,text) to authenticated;

create function public.set_sent_quote_panel_status(
  p_source text, p_key text, p_expected_at timestamptz, p_next text
) returns table(panel_status text, panel_status_changed_at timestamptz)
  language sql security invoker set search_path = ''
as $rpc$
 select * from app_private.set_sent_quote_panel_status(p_source,p_key,p_expected_at,p_next);
$rpc$;
revoke all on function public.set_sent_quote_panel_status(text,text,timestamptz,text) from public, anon, authenticated;
grant execute on function public.set_sent_quote_panel_status(text,text,timestamptz,text) to authenticated;
