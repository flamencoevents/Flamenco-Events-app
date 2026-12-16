-- Optional permit for one internal test. No permit is seeded or enabled.
create table app_private.panel_quote_pilot_permit (
 permit_id uuid primary key default gen_random_uuid(),
 staff_id uuid not null, request_id uuid not null,
 draft_id uuid not null unique references app_private.panel_quote_issue(draft_id) on delete restrict,
 review_hash text not null check (review_hash ~ '^[0-9a-f]{64}$'),
 total_cents bigint not null check (total_cents between 1 and 999999999),
 folder_id text not null check (folder_id ~ '^[A-Za-z0-9_-]{20,100}$'),
 group_id text not null check (group_id ~ '^[0-9]+(-[0-9]+)?@g[.]us$'),
 issued_at timestamptz not null default now(), expires_at timestamptz not null,
 revoked_at timestamptz, consumed_at timestamptz,
 unique (staff_id,request_id),
 foreign key (staff_id,request_id) references app_private.panel_quote_issue(staff_id,request_id) on delete restrict,
 check (expires_at > issued_at and expires_at <= issued_at + interval '30 minutes')
);
create unique index panel_quote_pilot_one_open on app_private.panel_quote_pilot_permit ((true)) where revoked_at is null;
alter table app_private.panel_quote_pilot_permit enable row level security;
revoke all on app_private.panel_quote_pilot_permit from public, anon, authenticated;

create function public.consume_panel_quote_pilot(
 p_permit uuid,p_staff uuid,p_request uuid,p_draft uuid,p_review text,p_total bigint,
 p_folder text,p_group text,p_authorized boolean
) returns jsonb language plpgsql security definer set search_path=''
as $fn$
declare
 p app_private.panel_quote_pilot_permit%rowtype;
 z app_private.panel_quote_issue%rowtype;
 at_time timestamptz;
begin
 if p_authorized is distinct from true
    or not exists(select 1 from public.profiles where id=p_staff and role='admin')
    or not exists(select 1 from public.app_runtime where singleton=true and test_mode is true for share) then return null; end if;
 select * into p from app_private.panel_quote_pilot_permit where permit_id=p_permit and staff_id=p_staff and request_id=p_request for update;
 if not found or p.revoked_at is not null or p.consumed_at is not null or p_draft is distinct from p.draft_id
    or p_review is distinct from p.review_hash or p_total is distinct from p.total_cents
    or p_folder is distinct from p.folder_id or p_group is distinct from p.group_id then return null; end if;
 select * into z from app_private.panel_quote_issue where staff_id=p_staff and request_id=p_request for update;
 at_time:=clock_timestamp();
 if not found or z.state<>'reviewed' or at_time<p.issued_at or at_time>=p.expires_at
    or z.review_expires_at is null or z.review_expires_at<=floor(extract(epoch from at_time))
    or z.draft_id is distinct from p.draft_id or z.review_hash is distinct from p.review_hash
    or z.reviewed_total_cents is distinct from p.total_cents
    or z.snapshot->>'client_name' is distinct from 'PRUEBA INTERNA · SIN VALIDEZ COMERCIAL' then return null; end if;
 update app_private.panel_quote_issue set state='issuing' where staff_id=p_staff and request_id=p_request;
 update app_private.panel_quote_pilot_permit set consumed_at=at_time where permit_id=p.permit_id;
 return jsonb_build_object('permit_id',p.permit_id,'folder_id',p.folder_id,'group_id',p.group_id,'expires_at',p.expires_at);
end;
$fn$;
revoke all on function public.consume_panel_quote_pilot(uuid,uuid,uuid,uuid,text,bigint,text,text,boolean) from public, anon, authenticated;
grant execute on function public.consume_panel_quote_pilot(uuid,uuid,uuid,uuid,text,bigint,text,text,boolean) to service_role;
