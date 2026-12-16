-- Read-only inspection used by the scoped Edge bridge. This does not consume any release.
create function public.panel_real_release_offer(p_staff uuid,p_request uuid) returns jsonb
language sql stable security definer set search_path='' as $fn$
 select jsonb_build_object('release_id',r.release_id,'approved',r.consumed_at is not null or (r.approved_at<=now() and r.expires_at>now()),
   'consumed',r.consumed_at is not null,'draft_id',r.draft_id,'review_hash',r.review_hash,'total_cents',r.total_cents,'expires_at',r.expires_at)
 from app_private.panel_real_release r
 join public.profiles p on p.id=r.staff_id
 where r.staff_id=p_staff and r.request_id=p_request and p.role='admin'
   and exists(select from public.app_runtime where singleton and test_mode is true);
$fn$;
revoke all on function public.panel_real_release_offer(uuid,uuid) from public, anon, authenticated;
grant execute on function public.panel_real_release_offer(uuid,uuid) to service_role;

create function public.panel_real_release_registry(
  p_release uuid,p_group text,p_folder text,p_cmd text,p_staff uuid,p_draft uuid,p_request uuid,p_review text,p_total bigint,
  p_number text,p_file text,p_sha text,p_created timestamptz
) returns jsonb language plpgsql security definer set search_path=''
as $fn$
declare
  z app_private.panel_quote_issue%rowtype;
  a app_private.panel_real_release%rowtype;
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
  if not exists(select 1 from public.app_runtime where singleton and test_mode is true for share)
     or exists(select 1 from app_private.panel_quote_pilot_permit
       where staff_id=p_staff and draft_id=p_draft and request_id=p_request) then
    raise exception 'No valid scoped real confirmation' using errcode='42501';
  end if;
  select * into a from app_private.panel_real_release where release_id=p_release;
  if not found or a.staff_id is distinct from p_staff or a.request_id is distinct from p_request
     or a.draft_id is distinct from p_draft or a.review_hash is distinct from p_review or a.total_cents is distinct from p_total
     or a.folder_id is distinct from p_folder or a.group_id is distinct from p_group or a.consumed_at is null
     or p_created<a.consumed_at or p_created>=a.expires_at or right(p_number,2)<>a.floor_year
     or left(p_number,-2)::int<=a.verified_floor then
    raise exception 'No valid scoped real PDF proof' using errcode='42501';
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
    'sourceKey',v_source,'copyAllowed',f.commercial_status='PENDIENTE_ENVIO' and f.sent_at is null and clock_timestamp()<a.expires_at);
end
$fn$;
revoke all on function public.panel_real_release_registry(uuid,text,text,text,uuid,uuid,uuid,text,bigint,text,text,text,timestamptz)
  from public, anon, authenticated;
grant execute on function public.panel_real_release_registry(uuid,text,text,text,uuid,uuid,uuid,text,bigint,text,text,text,timestamptz)
  to service_role;
