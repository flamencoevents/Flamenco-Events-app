\set ON_ERROR_STOP on
-- Run ONLY against a fresh disposable PostgreSQL instance; there are no production connections here.
do $$ begin
  if current_database() <> 'quote_fixture' or to_regclass('public.fe_quote_followups') is not null then
    raise exception 'Fixture requires an empty disposable quote_fixture database';
  end if;
end $$;
create role anon;
create role authenticated;
create role service_role bypassrls;
create schema app_private;
create schema auth;
grant usage on schema app_private,auth to authenticated;
create function auth.uid() returns uuid language sql stable as $$
 select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid
$$;
create table public.profiles(id uuid primary key, role text not null);
insert into public.profiles values ('10000000-0000-4000-8000-000000000001','sales'),('10000000-0000-4000-8000-000000000002','client');
create function app_private.is_staff() returns boolean language sql stable security definer set search_path=public as $$
 select exists(select 1 from public.profiles where id=auth.uid() and role in ('sales','admin'))
$$;
-- Exact 2026-12-15 production metadata snapshot for this single table (no records).
create table public.fe_quote_followups(
  source_key text not null,
  quote_number text not null,
  revision integer not null,
  brand text default 'FLAMENCO_EVENTS'::text not null,
  commercial_status text not null,
  sent_at timestamp with time zone not null,
  expires_at timestamp with time zone not null,
  contract_requested_at timestamp with time zone,
  client_label text default ''::text not null,
  event_date date,
  venue text default ''::text not null,
  pdf_url text not null,
  reminder_status text default 'PENDIENTE'::text not null,
  reminded_at timestamp with time zone,
  is_test boolean default true not null,
  synced_at timestamp with time zone default now() not null,
  constraint fe_quote_dates CHECK ((expires_at >= sent_at)),
  constraint fe_quote_contract CHECK (((commercial_status = 'ENVIADO'::text) OR (contract_requested_at IS NOT NULL))),
  constraint fe_quote_reference CHECK ((source_key = ((quote_number || '-v'::text) || (revision)::text))),
  constraint fe_quote_followups_pkey PRIMARY KEY (source_key),
  constraint fe_quote_followups_brand_check CHECK ((brand = 'FLAMENCO_EVENTS'::text)),
  constraint fe_quote_followups_revision_check CHECK (((revision >= 1) AND (revision <= 99))),
  constraint fe_quote_followups_source_key_check CHECK (((length(source_key) >= 4) AND (length(source_key) <= 90))),
  constraint fe_quote_followups_quote_number_check CHECK (((length(quote_number) >= 2) AND (length(quote_number) <= 70))),
  constraint fe_quote_followups_reminder_status_check CHECK ((reminder_status = ANY (ARRAY['PENDIENTE'::text, 'ENVIANDO'::text, 'ENVIADO_A_AZAHARA'::text, 'REVISAR_FECHA'::text, 'REVISAR_ENVIO'::text, 'EVENTO_PASADO'::text]))),
  constraint fe_quote_followups_commercial_status_check CHECK ((commercial_status = ANY (ARRAY['ENVIADO'::text, 'CERRADO'::text])))
);
CREATE INDEX fe_quote_followups_pending ON public.fe_quote_followups USING btree (expires_at) WHERE ((commercial_status = 'ENVIADO'::text) AND (reminder_status = 'PENDIENTE'::text));
alter table public.fe_quote_followups enable row level security;
create policy fe_quote_followups_team_read on public.fe_quote_followups for select to authenticated using ((select app_private.is_staff()));
grant select on public.fe_quote_followups to authenticated;
grant all on public.fe_quote_followups to service_role;
insert into public.fe_quote_followups
  (source_key,quote_number,revision,commercial_status,sent_at,expires_at,contract_requested_at,pdf_url,is_test)
values ('10000-v1','10000',1,'CERRADO','2020-03-20T20:30Z','2020-04-04T19:30Z','2020-03-21T20:30Z','https://drive.google.com/file/d/legacy_0/view',false);

insert into public.fe_quote_followups
  (source_key,quote_number,revision,commercial_status,sent_at,expires_at,pdf_url,is_test)
values ('10001-v1','10001',1,'ENVIADO','2020-03-20T20:30Z','2020-04-04T19:30Z','https://drive.google.com/file/d/legacy_1/view',false);

\ir ../migrations/20261215225500_commercial_pdf_followup_states.sql

create function public._test_assert(v boolean, m text) returns void language plpgsql as $$
begin if not coalesce(v,false) then raise exception 'Assertion failed: %',m; end if; end
$$;
select public._test_assert(
  not has_function_privilege('anon','public.set_commercial_quote_status(text,text,text)','execute')
  and not has_table_privilege('authenticated','public.fe_quote_followups','update')
  and not has_function_privilege('authenticated','public.register_generated_quote_followup(text,int,text,text,date,text,bool,timestamptz)','execute')
  and not has_function_privilege('authenticated','public.claim_commercial_quote_expiry(text,uuid)','execute')
  and not has_function_privilege('anon','public.check_commercial_quote_expiry_claim(text,uuid)','execute')
  and not has_function_privilege('authenticated','public.finish_commercial_quote_expiry_claim(text,uuid,text,text)','execute'),
  'table and function privileges');
select public._test_assert((select commercial_status='CERRADO' and contract_requested_at is not null and generated_at is null and expires_at='2020-04-04T19:30Z'::timestamptz from public.fe_quote_followups where source_key='10000-v1'),'legacy unchanged');
set role service_role;
select public.register_generated_quote_followup(n,1,'https://drive.google.com/file/d/test_'||n||'/view','Fake',null,'Example',n='20006',t::timestamptz) from
(values ('20001','2026-03-20T20:30Z'),('20002','2026-10-17T19:30Z'),('20003','2020-03-20T20:30Z'),('20004','2020-03-20T20:30Z'),('20005','2020-03-20T20:30Z'),('20006','2020-03-20T20:30Z'),('20007','2020-03-20T20:30Z')) f(n,t);
reset role;
select public._test_assert((select count(*)=7 and bool_and(sent_at is null and commercial_status='PENDIENTE_ENVIO' and generated_at is not null) from public.fe_quote_followups where quote_number like '2%'),'pending is un-sent');
select public._test_assert((select expires_at='2026-04-04T19:30Z'::timestamptz from public.fe_quote_followups where source_key='20001-v1'),'spring Madrid 15 calendar days');
select public._test_assert((select expires_at='2026-11-01T20:30Z'::timestamptz from public.fe_quote_followups where source_key='20002-v1'),'fall Madrid 15 calendar days');
set request.jwt.claim.sub='10000000-0000-4000-8000-000000000002';
set role authenticated;
do $$begin
  perform public.set_commercial_quote_status('20003-v1','PENDIENTE_ENVIO','ENVIADO');
  raise exception 'Unexpected success for non-staff';
exception when insufficient_privilege then null;
end$$;
reset role;
set request.jwt.claim.sub='10000000-0000-4000-8000-000000000001';
set role authenticated;
do $$begin
  perform public.set_commercial_quote_status('10001-v1','ENVIADO','CONFIRMADO');
  raise exception 'Unexpected legacy update success';
exception when raise_exception then
  if sqlerrm not like 'El estado cambió%' then raise; end if;
end$$;
select public.set_commercial_quote_status(n||'-v1','PENDIENTE_ENVIO','ENVIADO') from (values ('20003'),('20004'),('20005'),('20007')) s(n);
select public.set_commercial_quote_status('20004-v1','ENVIADO','CONFIRMADO');
do $$begin
  perform public.set_commercial_quote_status('20004-v1','ENVIADO','CANCELADO');
  raise exception 'Unexpected stale update success';
exception when raise_exception then
  if sqlerrm not like 'El estado cambió%' then raise; end if;
end$$;
reset role;
set role service_role;
update public.fe_quote_followups set commercial_status='ENVIADO',sent_at=now() where source_key='20006-v1';
select public._test_assert(not public.claim_commercial_quote_expiry('20004-v1','30000000-0000-4000-8000-000000000001'),'confirmed cannot claim');
select public._test_assert(not public.claim_commercial_quote_expiry('20006-v1','30000000-0000-4000-8000-000000000001'),'test cannot claim');
select public._test_assert(public.claim_commercial_quote_expiry('20003-v1','30000000-0000-4000-8000-000000000001'),'first genuine claim succeeds');
select public._test_assert(not public.claim_commercial_quote_expiry('20003-v1','30000000-0000-4000-8000-000000000002'),'other claim denied');
select public._test_assert(public.check_commercial_quote_expiry_claim('20003-v1','30000000-0000-4000-8000-000000000001'),'real claim recheck');
reset role;
set role authenticated;
select public.set_commercial_quote_status('20003-v1','ENVIADO','CANCELADO');
reset role;
set role service_role;
select public._test_assert(not public.check_commercial_quote_expiry_claim('20003-v1','30000000-0000-4000-8000-000000000001'),'cancel wins pre-dispatch recheck');
select public._test_assert(not public.finish_commercial_quote_expiry_claim('20003-v1','30000000-0000-4000-8000-000000000002','REVISAR_ENVIO'),'wrong actor claim rejected');
select public._test_assert(not public.finish_commercial_quote_expiry_claim('20003-v1','30000000-0000-4000-8000-000000000001','ACEPTADO_WHATSAPP'),'missing provider reference rejected');
select public._test_assert(public.finish_commercial_quote_expiry_claim('20003-v1','30000000-0000-4000-8000-000000000001','REVISAR_ENVIO'),'unknown persists for review');
select public._test_assert(public.claim_commercial_quote_expiry('20007-v1','30000000-0000-4000-8000-000000000001'),'second real quote claim');
select public._test_assert(public.finish_commercial_quote_expiry_claim('20007-v1','30000000-0000-4000-8000-000000000001','REVISAR_ENVIO'),'unknown persists while quote still Enviado');
select public._test_assert(not public.claim_commercial_quote_expiry('20007-v1','30000000-0000-4000-8000-000000000002'),'unknown cannot retry while otherwise eligible');
select public._test_assert((select reminder_status='REVISAR_ENVIO' and reminder_provider_id is null and reminded_at is null from public.fe_quote_followups where source_key='20003-v1'),'unknown not claimed as accepted');
select public._test_assert(public.register_generated_quote_followup('20003',1,'https://drive.google.com/file/d/test_20003/view','Fake',null,'Example',false,'2020-03-20T20:30Z')='20003-v1','registration fixed-key retry dedupes');
select public._test_assert((select commercial_status='CANCELADO' and expires_at='2020-04-04T19:30Z'::timestamptz from public.fe_quote_followups where source_key='20003-v1'),'retry did not reset decision or expiry');
reset role;
