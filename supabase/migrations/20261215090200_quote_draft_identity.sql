alter table public.fe_quote_followups add column issued_terms jsonb;
create function app_private.guard_issued_quote_terms() returns trigger language plpgsql set search_path='' as $$
begin
 if old.issued_terms is not null and new.issued_terms is distinct from old.issued_terms then
  raise exception 'Las condiciones emitidas de la revisión son inmutables';
 end if;
 return new;
end $$;
create trigger guard_issued_quote_terms before update on public.fe_quote_followups
 for each row execute function app_private.guard_issued_quote_terms();

alter table public.commercial_quote_decisions
  add column client_document text not null default '' check (length(client_document) <= 300),
  add column client_address text not null default '' check (length(client_address) <= 300);
drop function public.save_commercial_quote(text,integer,text,text);

create function public.save_commercial_quote(p_key text, p_version integer, p_decision text, p_client text default null, p_document text default null, p_address text default null)
returns public.commercial_quote_decisions language plpgsql security definer set search_path = '' as $$
declare
  q public.fe_quote_followups;
  d public.commercial_quote_decisions;
  terms public.accepted_quote_terms;
begin
  if auth.uid() is null or app_private.is_staff() is not true then
    raise exception 'Acceso reservado al equipo' using errcode = '42501';
  end if;
  select * into strict q from public.fe_quote_followups where source_key=p_key and brand='FLAMENCO_EVENTS' for update;
  if q.source_key is distinct from q.quote_number || '-v' || q.revision::text then
    raise exception 'Referencia de revisión incoherente';
  end if;
  select * into d from public.commercial_quote_decisions where source_key=p_key;
  if p_decision is null or p_decision not in ('Enviado','Confirmado','Rechazado') or ((p_client is not null or p_document is not null or p_address is not null) and p_decision <> 'Confirmado') then
    raise exception 'Decisión no válida';
  end if;
  if d.decision=p_decision and (p_client is null or d.client_name=btrim(p_client)) and (p_document is null or d.client_document=btrim(p_document)) and (p_address is null or d.client_address=btrim(p_address)) then return d; end if;
  if p_version is distinct from coalesce(d.version,0) then raise exception 'La ficha ha cambiado. Actualiza el panel.'; end if;
  if p_decision='Confirmado' and d.snapshot is null then
    if q.issued_terms is not null then
     d.snapshot := q.issued_terms || jsonb_build_object('quote_number',q.quote_number,'revision',q.revision,'event_date',q.event_date,'venue',q.venue,'pdf_url',q.pdf_url);
    else
    select * into terms from public.accepted_quote_terms where quote_number=q.quote_number and version=q.revision;
    if not found then raise exception 'Faltan las condiciones aceptadas de esta revisión'; end if;
    d.snapshot := jsonb_build_object('quote_number',q.quote_number,'revision',q.revision,'event_date',q.event_date,'venue',q.venue,'pdf_url',q.pdf_url,'terms_id',terms.id,'total_payable_eur',terms.total_payable_eur,'deposit_payable_eur',terms.deposit_payable_eur,'billing_mode',terms.billing_mode,'tax_details',terms.tax_details);
    end if;
  end if;
  insert into public.commercial_quote_decisions(source_key,decision,version,snapshot,client_name,client_document,client_address,updated_by)
  values (p_key,p_decision,coalesce(d.version,0)+1,d.snapshot,coalesce(btrim(p_client),d.client_name,''),coalesce(btrim(p_document),d.client_document,''),coalesce(btrim(p_address),d.client_address,''),auth.uid())
  on conflict (source_key) do update set decision=excluded.decision,version=excluded.version,snapshot=excluded.snapshot,
    client_name=excluded.client_name,client_document=excluded.client_document,client_address=excluded.client_address,updated_by=excluded.updated_by,updated_at=now()
  returning * into d;
  return d;
end $$;
revoke all on function public.save_commercial_quote(text,integer,text,text,text,text) from public,anon;
grant execute on function public.save_commercial_quote(text,integer,text,text,text,text) to authenticated;
