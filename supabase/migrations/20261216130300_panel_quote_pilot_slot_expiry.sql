-- A completed or timed-out pilot is historical, not a consumed global slot.
alter table app_private.panel_quote_pilot_permit
  add column slot_closed_at timestamptz,
  add constraint panel_quote_pilot_slot_closed_after_expiry check (slot_closed_at is null or slot_closed_at >= expires_at);
drop index app_private.panel_quote_pilot_one_open;
create unique index panel_quote_pilot_one_open on app_private.panel_quote_pilot_permit ((true))
  where revoked_at is null and slot_closed_at is null;

-- Optional test permit prepared by the server after review; never triggered by loading a page.
create or replace function public.panel_quote_pilot_offer(
 p_cmd text,p_staff uuid,p_request uuid,p_draft uuid,p_review text,p_total bigint,
 p_folder text,p_group text,p_until timestamptz
) returns jsonb language plpgsql security definer set search_path=''
as $fn$
declare
 z app_private.panel_quote_issue%rowtype;
 p app_private.panel_quote_pilot_permit%rowtype;
 t timestamptz;
 w app_private.panel_quote_pilot_window%rowtype;
begin
 if p_cmd is null or p_cmd not in ('prepare','read') or p_staff is null or p_request is null
    or p_draft is null or p_review is null or p_review !~ '^[0-9a-f]{64}$' or p_total is null or p_total not between 1 and 999999999
    or p_folder is null or p_folder !~ '^[A-Za-z0-9_-]{20,100}$' or p_group is null or p_group !~ '^[0-9]+(-[0-9]+)?@g[.]us$'
    or not exists(select 1 from public.profiles where id=p_staff and role='admin')
    or not exists(select 1 from public.app_runtime where singleton=true and test_mode is true for share) then return null; end if;
 -- Use the same permit → quote lock order as consumption and receipt.
 select * into p from app_private.panel_quote_pilot_permit where staff_id=p_staff and request_id=p_request for update;
 select * into z from app_private.panel_quote_issue where staff_id=p_staff and request_id=p_request for update;
 t:=clock_timestamp();
 if not found or z.draft_id is distinct from p_draft or z.review_hash is distinct from p_review or z.reviewed_total_cents is distinct from p_total
    or z.snapshot->>'client_name' is distinct from 'PRUEBA INTERNA · SIN VALIDEZ COMERCIAL' then return null; end if;
 if p.permit_id is null then
  if p_cmd<>'prepare' or z.state<>'reviewed' or p_until is null or not isfinite(p_until)
    or p_until<=t or p_until>t+interval '30 minutes'
    or z.review_expires_at is null or z.review_expires_at<=floor(extract(epoch from t)) then return null; end if;
  -- Lock the one configured window before releasing a genuinely expired slot.
  -- Keep revoked_at and receipts unchanged so past completed tests stay readable.
  select * into w from app_private.panel_quote_pilot_window where singleton=true for update;
  t:=clock_timestamp();
  if not found or w.staff_id is distinct from p_staff or w.folder_id is distinct from p_folder
     or w.group_id is distinct from p_group or t<w.opened_at or t>=w.expires_at
     or p_until>w.expires_at or p_until<w.expires_at-interval '1 millisecond'
     or p_until<=t or z.review_expires_at<=floor(extract(epoch from t))
     or exists(select from app_private.panel_quote_pilot_permit where issued_at>=w.opened_at and issued_at<w.expires_at)
     then return null; end if;
  update app_private.panel_quote_pilot_permit
    set slot_closed_at=t
    where revoked_at is null and slot_closed_at is null and expires_at<=t;
  insert into app_private.panel_quote_pilot_permit(staff_id,request_id,draft_id,review_hash,total_cents,folder_id,group_id,issued_at,expires_at)
   values(p_staff,p_request,p_draft,p_review,p_total,p_folder,p_group,t,p_until)
   on conflict do nothing returning * into p;
  if not found then return null; end if;
 end if;
 if p.revoked_at is not null or p.draft_id is distinct from p_draft or p.review_hash is distinct from p_review
    or p.total_cents is distinct from p_total or p.folder_id is distinct from p_folder or p.group_id is distinct from p_group then return null; end if;
 if p_cmd='prepare' and (p.consumed_at is not null or t>=p.expires_at) then return null; end if;
 return jsonb_build_object('permit_id',p.permit_id,'folder_id',p.folder_id,'group_id',p.group_id,'expires_at',p.expires_at,
  'consumed',p.consumed_at is not null);
end;
$fn$;
revoke all on function public.panel_quote_pilot_offer(text,uuid,uuid,uuid,text,bigint,text,text,timestamptz) from public, anon, authenticated;
grant execute on function public.panel_quote_pilot_offer(text,uuid,uuid,uuid,text,bigint,text,text,timestamptz) to service_role;
