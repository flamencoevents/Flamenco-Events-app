-- Dormant preparation only: no eligible window or authorization is created by this migration.
-- Official numeration remains in Apps Script; Supabase supplies a lower bound, never a sequence.
create table app_private.panel_real_release (
  release_id uuid primary key default gen_random_uuid(),
  staff_id uuid not null,
  request_id uuid not null,
  draft_id uuid not null unique references app_private.panel_quote_issue(draft_id) on delete restrict,
  review_hash text not null check (review_hash ~ '^[0-9a-f]{64}$'),
  total_cents bigint not null check (total_cents between 1 and 999999999),
  floor_year text not null check (floor_year ~ '^[0-9]{2}$'),
  verified_floor integer not null check (verified_floor between 0 and 99998),
  folder_id text not null check (folder_id ~ '^[A-Za-z0-9_-]{20,100}$'),
  group_id text not null check (group_id ~ '^[0-9]+(-[0-9]+)?@g[.]us$'),
  approved_at timestamptz not null default now(),
  expires_at timestamptz not null check (expires_at > approved_at and expires_at <= approved_at + interval '10 minutes'),
  consumed_at timestamptz,
  unique (staff_id,request_id),
  foreign key (staff_id,request_id) references app_private.panel_quote_issue(staff_id,request_id) on delete restrict
);
alter table app_private.panel_real_release enable row level security;
revoke all on app_private.panel_real_release from public, anon, authenticated;

-- The lower bound includes only official or explicitly imported commercial numbers.
-- Malformed sources never supply a number; Sheets/queue/current allocator checks remain authoritative.
create function app_private.panel_committed_number_floor(p_year text) returns integer
language sql stable security definer set search_path='' as $fn$
 with refs as (
  select quote_number as number from public.fe_quote_followups
   where not is_test and brand='FLAMENCO_EVENTS'
  union all
  select (regexp_match(split_part(request_notes,E'\n',1),'"number"[[:space:]]*:[[:space:]]*"([0-9]{5,7})"'))[1]
    from public.commercial_document_requests
   where kind='presupuesto' and status='Enviado manualmente'
     and request_notes like 'FE_MANUAL_CANVA_IMPORT_V1 %'
 )
 select coalesce(max(left(number,-2)::integer),0) from refs
    where p_year ~ '^[0-9]{2}$' and number ~ '^[0-9]{5,7}$' and right(number,2)=p_year
$fn$;
revoke all on function app_private.panel_committed_number_floor(text) from public, anon, authenticated;

-- Only the owner-approved exact record is eligible. Claim it with the same
-- DB transition used by other dispatches, in the same transaction. An expired
-- or already claimed permit cannot be adopted or replayed by another request.
create function public.consume_panel_real_release(
  p_release uuid,p_staff uuid,p_request uuid,p_draft uuid,p_review text,p_total bigint,
  p_authorized boolean,p_internal_copy_only boolean
) returns jsonb language plpgsql security definer set search_path='' as $fn$
declare
  a app_private.panel_real_release%rowtype;
  z app_private.panel_quote_issue%rowtype;
  t timestamptz; yy text; lo integer;
begin
  if p_release is null or p_authorized is distinct from true or p_internal_copy_only is distinct from true
     or not exists(select 1 from public.profiles where id=p_staff and role='admin')
     or not exists(select 1 from public.app_runtime where singleton and test_mode is true for share) then return null; end if;
  perform pg_advisory_xact_lock(hashtextextended('commercial-scope-real-v1',0));
  -- Match the standard quote command lock order before row transition.
  perform pg_advisory_xact_lock(hashtextextended('commercial-issue:'||p_staff::text||':'||p_request::text,0));
  select * into a from app_private.panel_real_release where release_id=p_release for update;
  if not found or a.staff_id is distinct from p_staff or a.request_id is distinct from p_request
     or a.draft_id is distinct from p_draft or a.review_hash is distinct from p_review or a.total_cents is distinct from p_total
     or a.consumed_at is not null then return null; end if;
  select * into z from app_private.panel_quote_issue where staff_id=p_staff and request_id=p_request for update;
  if not found then return null; end if;
  t:=clock_timestamp();
  yy:=to_char(t at time zone 'Europe/Madrid','YY');
  if t<a.approved_at or t>=a.expires_at or yy<>a.floor_year
     or z.state<>'reviewed' or z.review_expires_at is null or z.review_expires_at<=floor(extract(epoch from t))
     or z.review_hash is distinct from p_review or z.reviewed_total_cents is distinct from p_total
     or z.draft_id is distinct from p_draft
     or left(upper(z.snapshot->>'client_name'),14)='PRUEBA INTERNA'
     or exists(select from app_private.panel_quote_pilot_permit where draft_id=p_draft)
     or exists(select from app_private.panel_real_release b where b.release_id<>a.release_id
       and b.consumed_at is not null and b.expires_at>t)
  then return null; end if;
  lo:=greatest(a.verified_floor,app_private.panel_committed_number_floor(yy));
  if lo>=99999 then return null; end if;
  update app_private.panel_real_release set consumed_at=t where release_id=p_release;
  update app_private.panel_quote_issue set state='issuing' where staff_id=p_staff and request_id=p_request;
  return jsonb_build_object('release_id',a.release_id,'staff_id',a.staff_id,'request_id',a.request_id,'draft_id',a.draft_id,
    'review_hash',a.review_hash,'total_cents',a.total_cents,'expires_at',a.expires_at,
    'folder_id',a.folder_id,'group_id',a.group_id,'number_floor',jsonb_build_object('year',yy,'correlativo',lo));
end $fn$;
revoke all on function public.consume_panel_real_release(uuid,uuid,uuid,uuid,text,bigint,boolean,boolean) from public, anon, authenticated;
grant execute on function public.consume_panel_real_release(uuid,uuid,uuid,uuid,text,bigint,boolean,boolean) to service_role;
