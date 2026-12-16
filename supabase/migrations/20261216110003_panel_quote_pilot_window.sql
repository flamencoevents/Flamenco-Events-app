-- Metadata only, managed by the operator. Global test mode remains untouched.
create table app_private.panel_quote_pilot_window (
 singleton boolean primary key default true check(singleton),
 staff_id uuid not null,
 folder_id text not null check(folder_id ~ '^[A-Za-z0-9_-]{20,100}$'),
 group_id text not null check(group_id ~ '^[0-9]+(-[0-9]+)?@g[.]us$'),
 opened_at timestamptz not null default now(), expires_at timestamptz not null,
 check(expires_at>opened_at and expires_at<=opened_at+interval '30 minutes')
);
alter table app_private.panel_quote_pilot_window enable row level security;
revoke all on app_private.panel_quote_pilot_window from public, anon, authenticated;
create function public.panel_quote_pilot_window(p_staff uuid default null)
 returns jsonb language sql security definer set search_path=''
as $$
 select jsonb_build_object('staff_id',w.staff_id,'folder_id',w.folder_id,'group_id',w.group_id,'expires_at',w.expires_at)
 from app_private.panel_quote_pilot_window w
 where w.singleton and (p_staff is null or p_staff=w.staff_id) and clock_timestamp()>=w.opened_at
   and exists(select from public.app_runtime where singleton and test_mode is true)
   and exists(select from public.profiles where id=w.staff_id and role='admin')
$$;
revoke all on function public.panel_quote_pilot_window(uuid) from public, anon, authenticated;
grant execute on function public.panel_quote_pilot_window(uuid) to service_role;
