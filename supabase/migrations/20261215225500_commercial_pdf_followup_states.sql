-- Reuse the canonical follow-up record; Drive/WhatsApp internal copies aren't client sends.
alter table public.fe_quote_followups
  alter column sent_at drop not null,
  alter column expires_at drop not null,
  drop constraint fe_quote_contract,
  drop constraint fe_quote_followups_commercial_status_check,
  add constraint fe_quote_followups_commercial_status_check
    check (commercial_status in ('PENDIENTE_ENVIO','ENVIADO','CONFIRMADO','CANCELADO','CERRADO')),
  add constraint fe_quote_contract check (commercial_status <> 'CERRADO' or contract_requested_at is not null),
  add constraint fe_quote_send_receipt check (
    (commercial_status not in ('ENVIADO','CERRADO') or sent_at is not null)
    and (commercial_status <> 'PENDIENTE_ENVIO' or (sent_at is null and expires_at is null))
    and (expires_at is null or sent_at is not null)
  );

-- Only server-side generation, after receiving the actual PDF, may register it.
-- Note service_role is granted only this function; the current trusted sync path keeps its existing permissions.
create function public.register_generated_quote_followup(
  p_quote_number text, p_revision integer, p_pdf_url text,
  p_client_label text, p_event_date date, p_venue text, p_is_test boolean
) returns text
language plpgsql security invoker set search_path = '' as $$
declare v_key text := p_quote_number || '-v' || p_revision; v_saved_url text; v_test boolean;
begin
  if p_pdf_url is null or p_pdf_url !~ '^https://drive[.]google[.]com/file/d/[A-Za-z0-9_-]+/view$' then
    raise exception 'Se requiere el enlace privado del PDF';
  end if;
  insert into public.fe_quote_followups
    (source_key,quote_number,revision,commercial_status,client_label,event_date,venue,pdf_url,is_test)
    values (v_key,p_quote_number,p_revision,'PENDIENTE_ENVIO',p_client_label,p_event_date,p_venue,p_pdf_url,p_is_test)
    on conflict (source_key) do nothing;
  select f.pdf_url,f.is_test into v_saved_url,v_test from public.fe_quote_followups f where f.source_key=v_key;
  if not found or v_saved_url is distinct from p_pdf_url or v_test is distinct from p_is_test then
    raise exception 'La referencia ya corresponde a otro documento o modo';
  end if;
  return v_key;
end
$$;
revoke all on function public.register_generated_quote_followup(text,integer,text,text,date,text,boolean)
  from public, anon, authenticated;
grant execute on function public.register_generated_quote_followup(text,integer,text,text,date,text,boolean) to service_role;

-- The caller asserts that the customer was already sent the PDF. This operation never contacts anyone.
-- Both expected state and the transition are matched atomically, so a stale tab cannot undo a later decision.
create function app_private.set_commercial_quote_status(p_source_key text,p_expected text,p_next text)
returns table (commercial_status text,sent_at timestamptz)
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null or not app_private.is_staff() then
    raise exception using errcode='42501',message='Acceso comercial requerido';
  end if;
  if not coalesce(
    (p_expected='PENDIENTE_ENVIO' and p_next in ('ENVIADO','CANCELADO'))
    or (p_expected='ENVIADO' and p_next in ('CONFIRMADO','CANCELADO'))
    or (p_expected='CONFIRMADO' and p_next='CANCELADO'), false) then
    raise exception 'Cambio de estado no permitido';
  end if;
  return query
    update public.fe_quote_followups as f
       set commercial_status=p_next,
           sent_at=case when p_next='ENVIADO' then statement_timestamp() else f.sent_at end
     where f.source_key=p_source_key and f.brand='FLAMENCO_EVENTS' and not f.is_test
       and f.commercial_status=p_expected
       and f.pdf_url ~ '^https://drive[.]google[.]com/file/d/[A-Za-z0-9_-]+/view([?][^#]*)?$'
    returning f.commercial_status,f.sent_at;
  if not found then
    raise exception 'El estado cambió, no existe un PDF válido o es un presupuesto de prueba. Recarga el listado.';
  end if;
end
$$;
revoke all on function app_private.set_commercial_quote_status(text,text,text) from public, anon;
grant execute on function app_private.set_commercial_quote_status(text,text,text) to authenticated;

create function public.set_commercial_quote_status(p_source_key text,p_expected text,p_next text)
returns table (commercial_status text,sent_at timestamptz)
language sql security invoker set search_path = '' as $$
  select * from app_private.set_commercial_quote_status(p_source_key,p_expected,p_next)
$$;
revoke all on function public.set_commercial_quote_status(text,text,text) from public, anon;
grant execute on function public.set_commercial_quote_status(text,text,text) to authenticated;
