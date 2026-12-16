-- Opened only by an authorized operator and pinned to the checked internal destinations.
alter table app_private.panel_real_review_window
 add column folder_id text check(folder_id ~ '^[A-Za-z0-9_-]{20,100}$'),
 add column group_id text check(group_id ~ '^[0-9]+(-[0-9]+)?@g[.]us$'),
 add column verified_floor integer check(verified_floor between 0 and 99998);
create function public.panel_prepare_real_release(p_staff uuid,p_request uuid,p_draft uuid,p_review text,p_total bigint)
returns jsonb language plpgsql security definer set search_path='' as $fn$
declare w app_private.panel_real_review_window%rowtype;
 z app_private.panel_quote_issue%rowtype; a app_private.panel_real_release%rowtype;
 t timestamptz; yy text; floor_value integer;
begin
 if not public.panel_real_review_enabled(p_staff) or p_request is null or p_draft is null
    or p_review is null or p_review !~ '^[0-9a-f]{64}$' or p_total is null or p_total not between 1 and 999999999 then return null; end if;
 perform pg_advisory_xact_lock(hashtextextended('commercial-scope-real-v1',0));
 perform pg_advisory_xact_lock(hashtextextended('commercial-issue:'||p_staff::text||':'||p_request::text,0));
 select * into w from app_private.panel_real_review_window where singleton and staff_id=p_staff for update;
 t:=clock_timestamp(); yy:=to_char(t at time zone 'Europe/Madrid','YY');
 if not found or t<w.opened_at or t>=w.expires_at or w.folder_id is null or w.group_id is null or w.verified_floor is null then return null; end if;
 select * into z from app_private.panel_quote_issue q where q.staff_id=p_staff and q.request_id=p_request for update;
 if not found or z.state<>'reviewed' or z.draft_id is distinct from p_draft or z.review_hash is distinct from p_review
    or z.reviewed_total_cents is distinct from p_total or z.review_expires_at<=floor(extract(epoch from t))
    or upper(coalesce(z.snapshot->>'client_name','')) like 'PRUEBA INTERNA%'
    or exists(select from app_private.panel_quote_pilot_permit where draft_id=p_draft) then return null; end if;
 select * into a from app_private.panel_real_release r where r.staff_id=p_staff and r.request_id=p_request;
 if found then
  if a.review_hash is distinct from p_review or a.total_cents is distinct from p_total or a.draft_id is distinct from p_draft
     or a.approved_at<w.opened_at or a.expires_at<=t or a.consumed_at is not null then return null; end if;
  return public.panel_real_release_offer(p_staff,p_request);
 end if;
 if exists(select from app_private.panel_real_release r where r.approved_at>=w.opened_at and r.approved_at<w.expires_at)
    or exists(select from app_private.panel_real_release r join app_private.panel_quote_issue q using(staff_id,request_id)
        where r.consumed_at is not null and q.state in ('issuing','pending','review')) then return null; end if;
 floor_value:=greatest(w.verified_floor,app_private.panel_committed_number_floor(yy));
 if floor_value>=99999 then return null; end if;
 insert into app_private.panel_real_release(staff_id,request_id,draft_id,review_hash,total_cents,floor_year,verified_floor,folder_id,group_id,approved_at,expires_at)
  values(p_staff,p_request,p_draft,p_review,p_total,yy,floor_value,w.folder_id,w.group_id,t,least(w.expires_at,t+interval '10 minutes'));
 return public.panel_real_release_offer(p_staff,p_request);
end $fn$;
revoke all on function public.panel_prepare_real_release(uuid,uuid,uuid,text,bigint) from public, anon, authenticated;
grant execute on function public.panel_prepare_real_release(uuid,uuid,uuid,text,bigint) to service_role;
