-- Proof for a marked pilot PDF, never an official follow-up.
alter table app_private.panel_quote_pilot_permit
 add column file_id text unique,
 add column file_sha256 text,
 add column file_created_at timestamptz,
 add column test_number text unique,
 add constraint panel_quote_pilot_complete_pdf check (
   (file_id is null and file_sha256 is null and file_created_at is null and test_number is null)
   or (file_id is not null and file_sha256 is not null and file_created_at is not null and test_number is not null and consumed_at is not null)
 ),
 add constraint panel_quote_pilot_test_number check (test_number is null or test_number ~ '^X[0-9]{2}-P[0-9]{6}$');

create function public.panel_quote_pilot_pdf_receipt(
 p_cmd text,p_permit uuid,p_staff uuid,p_request uuid,p_draft uuid,p_review text,p_total bigint,
 p_folder text,p_group text,p_test_number text,p_file text,p_sha text,p_created timestamptz
) returns jsonb language plpgsql security definer set search_path=''
as $fn$
declare
 p app_private.panel_quote_pilot_permit%rowtype;
 z app_private.panel_quote_issue%rowtype;
 at_time timestamptz;
begin
 if p_cmd is null or p_cmd not in ('register','read') or p_test_number is null or p_test_number !~ '^X[0-9]{2}-P[0-9]{6}$'
    or p_file is null or p_file !~ '^[A-Za-z0-9_-]{20,100}$' or p_sha is null or p_sha !~ '^[0-9a-f]{64}$'
    or p_created is null or not isfinite(p_created)
    or not exists(select 1 from public.profiles where id=p_staff and role='admin')
    or not exists(select 1 from public.app_runtime where singleton=true and test_mode is true for share) then return null; end if;
 select * into p from app_private.panel_quote_pilot_permit where permit_id=p_permit and staff_id=p_staff and request_id=p_request for update;
 if not found or p.revoked_at is not null or p.consumed_at is null or p_draft is distinct from p.draft_id
    or p_review is distinct from p.review_hash or p_total is distinct from p.total_cents
    or p_folder is distinct from p.folder_id or p_group is distinct from p.group_id then return null; end if;
 select * into z from app_private.panel_quote_issue where staff_id=p_staff and request_id=p_request for share;
 at_time:=clock_timestamp();
 if not found or z.state not in ('issuing','pending','ready','review') or p_created<p.consumed_at or p_created>at_time
    or z.draft_id is distinct from p.draft_id or z.review_hash is distinct from p.review_hash
    or z.reviewed_total_cents is distinct from p.total_cents then return null; end if;
 if p.file_id is null then
  if p_cmd<>'register' or at_time>=p.expires_at then return null; end if;
  update app_private.panel_quote_pilot_permit set file_id=p_file,file_sha256=p_sha,file_created_at=p_created,test_number=p_test_number
    where permit_id=p.permit_id returning * into p;
 end if;
 if p.file_id is distinct from p_file or p.file_created_at is distinct from p_created
    or p.file_sha256 is distinct from p_sha or p.test_number is distinct from p_test_number then return null; end if;
 return jsonb_build_object('listed',true,'fileId',p.file_id,'reviewHash',p.review_hash,'sourceKey',p.test_number||'-v1',
  'copyAllowed',at_time<p.expires_at);
end;
$fn$;
revoke all on function public.panel_quote_pilot_pdf_receipt(text,uuid,uuid,uuid,uuid,text,bigint,text,text,text,text,text,timestamptz) from public, anon, authenticated;
grant execute on function public.panel_quote_pilot_pdf_receipt(text,uuid,uuid,uuid,uuid,text,bigint,text,text,text,text,text,timestamptz) to service_role;
