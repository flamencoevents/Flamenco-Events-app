-- Depends on 20261215225300_panel_quote_issue_claim and the exact
-- 20261215225500_commercial_pdf_followup_states from the follow-up draft.
-- No external I/O, backfill, or update to customer-sent or accounting state.
alter table app_private.panel_quote_issue
  add column registered_source_key text unique references public.fe_quote_followups(source_key) on delete restrict,
  add column registered_pdf_file_id text unique,
  add column registered_pdf_sha256 text,
  add column registered_pdf_created_at timestamptz,
  add constraint panel_pdf_registry_complete check (
    (registered_source_key is null and registered_pdf_file_id is null
      and registered_pdf_sha256 is null and registered_pdf_created_at is null)
    or (registered_source_key is not null and registered_pdf_file_id is not null
      and registered_pdf_sha256 is not null and registered_pdf_created_at is not null)
  );

-- Only the trusted callback verifies the same private Drive file, its parent,
-- creation time and hash and passes this evidence after authenticating the native
-- provider. Customer and issuance fields are derived from the sealed Panel row.
create function public.panel_pdf_registry(
  p_cmd text,p_staff uuid,p_draft uuid,p_request uuid,p_review text,p_total bigint,
  p_number text,p_file text,p_sha text,p_created timestamptz
) returns jsonb language plpgsql security definer set search_path=''
as $fn$
declare
  z app_private.panel_quote_issue%rowtype;
  f public.fe_quote_followups%rowtype;
  v_source text:=p_number||'-v1';
  v_url text:='https://drive.google.com/file/d/'||p_file||'/view';
begin
  if p_cmd is null or p_cmd not in ('register','read') or p_staff is null or p_draft is null
     or p_request is null or p_review is null or p_review !~ '^[0-9a-f]{64}$'
     or p_total is null or p_total not between 1 and 999999999
     or p_number is null or p_number !~ '^[0-9]{5,7}$'
     or p_file is null or p_file !~ '^[A-Za-z0-9_-]{20,100}$'
     or p_sha is null or p_sha !~ '^[0-9a-f]{64}$'
     or p_created is null or not isfinite(p_created) or p_created > statement_timestamp() then
    raise exception 'Invalid private PDF proof' using errcode='22023';
  end if;
  -- Do not let a pilot confirmation enter the official commercial ledger.
  if not exists(select 1 from public.app_runtime where singleton and test_mode is false for share)
     or exists(select 1 from app_private.panel_quote_pilot_permit
       where staff_id=p_staff and draft_id=p_draft and request_id=p_request) then
    raise exception 'Official registry unavailable for this mode or a pilot confirmation' using errcode='42501';
  end if;
  if not exists(select 1 from public.profiles where id=p_staff and role in ('admin','sales')) then
    raise exception 'Unverified issuer' using errcode='42501';
  end if;
  if p_cmd='register' then
    select * into z from app_private.panel_quote_issue
      where staff_id=p_staff and draft_id=p_draft and request_id=p_request for update;
  else
    select * into z from app_private.panel_quote_issue
      where staff_id=p_staff and draft_id=p_draft and request_id=p_request;
  end if;
  if not found or z.state not in ('issuing','pending','ready','review') or
     z.review_hash is distinct from p_review or z.reviewed_total_cents is distinct from p_total
     or p_created < z.created_at then
    raise exception 'No matching consumed confirmation' using errcode='22023';
  end if;
  if z.registered_source_key is null then
    if p_cmd='read' then return null; end if;
    -- Do not adopt a historical or parallel row even if it happens to contain
    -- a matching number. Both inserts/updates are in the same transaction.
    insert into public.fe_quote_followups
      (source_key,quote_number,revision,commercial_status,client_label,event_date,venue,pdf_url,is_test,generated_at,expires_at)
      values (v_source,p_number,1,'PENDIENTE_ENVIO',z.snapshot->>'client_name',(z.snapshot->>'event_date')::date,
       z.snapshot->>'venue',v_url,false,p_created,
       (((p_created at time zone 'Europe/Madrid')+interval '15 days') at time zone 'Europe/Madrid'));
    update app_private.panel_quote_issue set registered_source_key=v_source,registered_pdf_file_id=p_file,
      registered_pdf_sha256=p_sha,registered_pdf_created_at=p_created
      where staff_id=p_staff and draft_id=p_draft and request_id=p_request returning * into z;
  end if;
  if z.registered_source_key is distinct from v_source or z.registered_pdf_file_id is distinct from p_file
     or z.registered_pdf_sha256 is distinct from p_sha or z.registered_pdf_created_at is distinct from p_created then
    raise exception 'Conflicting registered PDF proof' using errcode='22023';
  end if;
  select * into f from public.fe_quote_followups where source_key=v_source and brand='FLAMENCO_EVENTS';
  if not found or f.pdf_url is distinct from v_url or f.is_test or f.generated_at is distinct from p_created
     or f.quote_number is distinct from p_number or f.revision<>1 then
    raise exception 'Commercial record differs from private PDF proof' using errcode='22023';
  end if;
  return jsonb_build_object('listed',true,'fileId',p_file,'reviewHash',p_review,
    'sourceKey',v_source,'copyAllowed',f.commercial_status='PENDIENTE_ENVIO' and f.sent_at is null);
end
$fn$;
revoke all on function public.panel_pdf_registry(text,uuid,uuid,uuid,text,bigint,text,text,text,timestamptz)
  from public, anon, authenticated;
grant execute on function public.panel_pdf_registry(text,uuid,uuid,uuid,text,bigint,text,text,text,timestamptz)
  to service_role;
