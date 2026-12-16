-- Independent window for read-only owner review. No PDF, sequence or sender
-- can be enabled by opening this window alone.
create table app_private.panel_real_review_window (
 singleton boolean primary key default true check(singleton),
 staff_id uuid not null,
 opened_at timestamptz not null default now(),
 expires_at timestamptz not null check(expires_at>opened_at and expires_at<=opened_at+interval '30 minutes')
);
alter table app_private.panel_real_review_window enable row level security;
revoke all on app_private.panel_real_review_window from public, anon, authenticated;
create function public.panel_real_review_enabled(p_staff uuid) returns boolean
language sql stable security definer set search_path='' as $fn$
 select exists(select 1 from app_private.panel_real_review_window w join public.profiles p on p.id=w.staff_id
  join public.app_runtime r on r.singleton and r.test_mode is true
  where w.singleton and w.staff_id=p_staff and p.role='admin' and now()>=w.opened_at and now()<w.expires_at);
$fn$;
revoke all on function public.panel_real_review_enabled(uuid) from public, anon, authenticated;
grant execute on function public.panel_real_review_enabled(uuid) to service_role;
