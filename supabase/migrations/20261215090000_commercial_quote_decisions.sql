-- Sales decisions belong to the exact synchronized revision. The bridge only owns followups.
create table public.commercial_quote_decisions (
  source_key text primary key references public.fe_quote_followups(source_key),
  decision text not null check (decision in ('Enviado','Confirmado','Rechazado')),
  version integer not null default 1,
  snapshot jsonb,
  client_name text not null default '' check (length(client_name) <= 160),
  updated_by uuid not null references auth.users(id),
  updated_at timestamptz not null default now(),
  check (decision <> 'Confirmado' or snapshot is not null)
);
alter table public.commercial_quote_decisions enable row level security;
revoke all on public.commercial_quote_decisions from public, anon, authenticated;
grant select on public.commercial_quote_decisions to authenticated;
create policy read_staff_decisions on public.commercial_quote_decisions for select to authenticated
  using ((select app_private.is_staff()));

create function public.save_commercial_quote(p_key text, p_version integer, p_decision text, p_client text default null)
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
  if p_decision is null or p_decision not in ('Enviado','Confirmado','Rechazado') or (p_client is not null and p_decision <> 'Confirmado') then
    raise exception 'Decisión no válida';
  end if;
  if d.decision=p_decision and (p_client is null or d.client_name=btrim(p_client)) then return d; end if;
  if p_version is distinct from coalesce(d.version,0) then raise exception 'La ficha ha cambiado. Actualiza el panel.'; end if;
  if p_decision='Confirmado' and d.snapshot is null then
    select * into terms from public.accepted_quote_terms where quote_number=q.quote_number and version=q.revision;
    if not found then raise exception 'Faltan las condiciones aceptadas de esta revisión'; end if;
    d.snapshot := jsonb_build_object('quote_number',q.quote_number,'revision',q.revision,'event_date',q.event_date,'venue',q.venue,'pdf_url',q.pdf_url,'terms_id',terms.id,'total_payable_eur',terms.total_payable_eur,'deposit_payable_eur',terms.deposit_payable_eur,'billing_mode',terms.billing_mode,'tax_details',terms.tax_details);
  end if;
  insert into public.commercial_quote_decisions(source_key,decision,version,snapshot,client_name,updated_by)
  values (p_key,p_decision,coalesce(d.version,0)+1,d.snapshot,coalesce(btrim(p_client),d.client_name,''),auth.uid())
  on conflict (source_key) do update set decision=excluded.decision,version=excluded.version,snapshot=excluded.snapshot,
    client_name=excluded.client_name,updated_by=excluded.updated_by,updated_at=now()
  returning * into d;
  return d;
end $$;
revoke all on function public.save_commercial_quote(text,integer,text,text) from public,anon;
grant execute on function public.save_commercial_quote(text,integer,text,text) to authenticated;
