-- Server-sealed origins and idempotent claims for the explicit Panel issue action.
-- This migration performs no dispatch and does not adopt existing commercial drafts.
create table app_private.panel_quote_issue (
  staff_id uuid not null,
  request_id uuid not null,
  draft_id uuid not null unique references public.commercial_document_requests(id) on delete restrict,
  snapshot jsonb not null,
  state text not null default 'prepared' check (state in ('prepared','reviewed','issuing','pending','ready','review')),
  review_hash text check (review_hash is null or review_hash ~ '^[0-9a-f]{64}$'),
  reviewed_total_cents bigint check (reviewed_total_cents between 1 and 999999999),
  review_expires_at bigint,
  receipt jsonb,
  created_at timestamptz not null default now(),
  primary key (staff_id,request_id)
);
alter table app_private.panel_quote_issue enable row level security;
revoke all on app_private.panel_quote_issue from public, anon, authenticated;

create function app_private.panel_quote_issue_command(
  p_cmd text,p_staff uuid,p_request uuid,p_data jsonb
) returns jsonb language plpgsql security definer set search_path=''
as $fn$
declare
  z app_private.panel_quote_issue%rowtype;
  d public.commercial_document_requests%rowtype;
  f jsonb;
  ts bigint := floor(extract(epoch from clock_timestamp()));
  ex bigint;
begin
  if p_staff is null or p_request is null or p_data is null or jsonb_typeof(p_data)<>'object'
    or not exists(select 1 from public.profiles where id=p_staff and role in ('admin','sales')) then
    raise exception 'Invalid panel issuer' using errcode='42501';
  end if;
  -- Serialization precedes first INSERT; browser IDs never serve as draft IDs.
  perform pg_advisory_xact_lock(hashtextextended('commercial-issue:'||p_staff::text||':'||p_request::text,0));
  select * into z from app_private.panel_quote_issue where staff_id=p_staff and request_id=p_request for update;
  if p_cmd='prepare' then
    f:=p_data->'form';
    if jsonb_typeof(f) is distinct from 'object' or octet_length(f::text)>5600 then
      raise exception 'Invalid panel form' using errcode='22023';
    end if;
    if z.draft_id is null then
      if left(coalesce(f->>'request_notes',''),17)<>'FE_QUOTE_SPEC_V1 ' then
        raise exception 'Invalid panel form origin' using errcode='22023';
      end if;
      insert into public.commercial_document_requests(kind,client_name,venue,event_date,event_description,request_notes,created_by)
       values('presupuesto',f->>'client_name',f->>'venue',(f->>'event_date')::date,f->>'event_description',f->>'request_notes',p_staff) returning * into d;
      insert into app_private.panel_quote_issue(staff_id,request_id,draft_id,snapshot)
      values(p_staff,p_request,d.id,f||jsonb_build_object('id',d.id,'kind',d.kind,'created_by',d.created_by,'created_at',d.created_at))
      returning * into z;
    elsif z.snapshot-'id'-'kind'-'created_by'-'created_at'<>f then
      raise exception 'Panel request already has a different form' using errcode='22023';
    end if;
  elsif z.draft_id is null then
    return null;
  elsif p_cmd='review' then
    ex:=(p_data->>'expires_at')::bigint;
    if z.state not in ('prepared','reviewed') or ex is null or ex<=ts or ex>ts+310
       or (p_data->>'review_hash')!~'^[0-9a-f]{64}$' or p_data->>'review_hash' is null
       or (p_data->>'approved_total_cents') is null then return null; end if;
    update app_private.panel_quote_issue set state='reviewed',review_hash=p_data->>'review_hash',reviewed_total_cents=(p_data->>'approved_total_cents')::bigint,review_expires_at=ex
      where staff_id=p_staff and request_id=p_request returning * into z;
  elsif p_cmd='claim' then
    if z.state<>'reviewed' or z.review_expires_at<=ts or (p_data->>'review_hash') is distinct from z.review_hash
       or (p_data->>'approved_total_cents')::bigint is distinct from z.reviewed_total_cents then return null; end if;
    update app_private.panel_quote_issue set state='issuing' where staff_id=p_staff and request_id=p_request returning * into z;
  elsif p_cmd='finish' then
    if z.state<>'issuing' or (p_data->>'state') is null or (p_data->>'state') not in ('pending','ready','review')
       or jsonb_typeof(p_data->'receipt') is distinct from 'object' or octet_length((p_data->'receipt')::text)>1200 then return null; end if;
    update app_private.panel_quote_issue set state=p_data->>'state',receipt=p_data->'receipt'
      where staff_id=p_staff and request_id=p_request returning * into z;
  elsif p_cmd<>'read' then
    raise exception 'Invalid panel command' using errcode='22023';
  end if;
  return to_jsonb(z);
end;
$fn$;
revoke all on function app_private.panel_quote_issue_command(text,uuid,uuid,jsonb) from public, anon, authenticated;
grant usage on schema app_private to service_role;
grant execute on function app_private.panel_quote_issue_command(text,uuid,uuid,jsonb) to service_role;
create function public.panel_quote_issue_command(p_cmd text,p_staff uuid,p_request uuid,p_data jsonb default '{}'::jsonb)
 returns jsonb language sql security invoker set search_path=''
as $$
 select app_private.panel_quote_issue_command(p_cmd,p_staff,p_request,p_data)
$$;
revoke all on function public.panel_quote_issue_command(text,uuid,uuid,jsonb) from public, anon, authenticated;
grant execute on function public.panel_quote_issue_command(text,uuid,uuid,jsonb) to service_role;
