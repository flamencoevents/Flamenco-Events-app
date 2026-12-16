\set ON_ERROR_STOP on
-- Run only against the same fresh, disposable quote_fixture as the expiry suite.
\ir commercial-quote-status-isolated.sql
create table public.commercial_document_requests (
 id uuid primary key default gen_random_uuid(), kind text not null, client_name text not null,
 venue text not null, event_date date, event_description text not null, request_notes text not null,
 created_by uuid not null, created_at timestamptz not null default now()
);
\ir ../migrations/20261215225300_panel_quote_issue_claim.sql
\ir ../migrations/20261216050000_panel_pdf_registry.sql

select public._test_assert(not has_function_privilege('authenticated',
 'public.panel_pdf_registry(text,uuid,uuid,uuid,text,bigint,text,text,text,timestamptz)','execute')
 and not has_function_privilege('anon',
 'public.panel_pdf_registry(text,uuid,uuid,uuid,text,bigint,text,text,text,timestamptz)','execute'),
 'only the service callback can register a file');
set role service_role;
do $test$
declare
  staff uuid:='10000000-0000-4000-8000-000000000001'; req uuid:='30000000-0000-4000-8000-000000000100';
  req2 uuid:='30000000-0000-4000-8000-000000000101'; draft uuid; other_draft uuid;
  f jsonb:='{"client_name":"Prueba sintética","venue":"Recinto sintético","event_date":"2027-01-20","event_description":"1 pase","request_notes":"FE_QUOTE_SPEC_V1 {}"}';
  t timestamptz:=statement_timestamp(); proof text:=repeat('a',64); pdf text:=repeat('d',64);
  file_id text:='abcdefghijklmnopqrstuvw12345';
begin
  draft:=(public.panel_quote_issue_command('prepare',staff,req,jsonb_build_object('form',f))->>'draft_id')::uuid;
  perform public.panel_quote_issue_command('review',staff,req,jsonb_build_object('review_hash',proof,
   'expires_at',floor(extract(epoch from clock_timestamp()))+200,'approved_total_cents',79000));
  begin
    perform public.panel_pdf_registry('register',staff,draft,req,proof,79000,'35626',file_id,pdf,t);
    raise exception 'Unclaimed ticket registered a PDF';
  exception when invalid_parameter_value then null;
  end;
  perform public.panel_quote_issue_command('claim',staff,req,jsonb_build_object('review_hash',proof,'approved_total_cents',79000));
  if public.panel_pdf_registry('read',staff,draft,req,proof,79000,'35626',file_id,pdf,t) is not null then
    raise exception 'Read materialized the PDF registration';
  end if;
  begin
    perform public.panel_pdf_registry('register',staff,draft,req2,proof,79000,'35626',file_id,pdf,t);
    raise exception 'Wrong request id registered a PDF';
  exception when invalid_parameter_value then null;
  end;
  if not (public.panel_pdf_registry('register',staff,draft,req,proof,79000,'35626',file_id,pdf,t)->>'copyAllowed')::boolean then
    raise exception 'Exact PDF was not registered';
  end if;
  if public.panel_pdf_registry('read',staff,draft,req,proof,79000,'35626',file_id,pdf,t)
     is distinct from public.panel_pdf_registry('register',staff,draft,req,proof,79000,'35626',file_id,pdf,t) then
    raise exception 'Retry did not preserve the exact receipt';
  end if;
  begin
    perform public.panel_pdf_registry('register',staff,draft,req,proof,79000,'35626',file_id,repeat('e',64),t);
    raise exception 'Changed hash registered a second version';
  exception when invalid_parameter_value then null;
  end;
  other_draft:=(public.panel_quote_issue_command('prepare',staff,req2,jsonb_build_object('form',f))->>'draft_id')::uuid;
  perform public.panel_quote_issue_command('review',staff,req2,jsonb_build_object('review_hash',proof,
   'expires_at',floor(extract(epoch from clock_timestamp()))+200,'approved_total_cents',79000));
  perform public.panel_quote_issue_command('claim',staff,req2,jsonb_build_object('review_hash',proof,'approved_total_cents',79000));
  begin
    perform public.panel_pdf_registry('register',staff,other_draft,req2,proof,79000,'35726',file_id,pdf,t);
    raise exception 'A PDF was adopted by another claim';
  exception when unique_violation then null;
  end;
  begin
    perform public.panel_pdf_registry('register',staff,other_draft,req2,proof,79000,'10001',file_id||'a',pdf,t);
    raise exception 'Historical record was adopted';
  exception when unique_violation then null;
  end;
  if exists(select 1 from public.fe_quote_followups where source_key='35726-v1') then
    raise exception 'Rejected claim left an extra commercial row';
  end if;
  if not (select commercial_status='PENDIENTE_ENVIO' and client_label='Prueba sintética'
     and venue='Recinto sintético' and sent_at is null and generated_at=t
     and expires_at=(((t at time zone 'Europe/Madrid')+interval '15 days') at time zone 'Europe/Madrid')
     from public.fe_quote_followups where source_key='35626-v1') then raise exception 'Wrong record created'; end if;
  update public.fe_quote_followups set commercial_status='CANCELADO' where source_key='35626-v1';
  if (public.panel_pdf_registry('read',staff,draft,req,proof,79000,'35626',file_id,pdf,t)->>'copyAllowed')::boolean then
    raise exception 'Cancelled quote still grants copy';
  end if;
end
$test$;
reset role;
\echo PASS: confirmed Panel PDF registration and cancellation
