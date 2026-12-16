alter table app_private.panel_real_review_window add constraint panel_real_review_window_start_2027 check (opened_at >= timestamptz '2027-01-01 00:00:00+01');
alter table app_private.panel_real_release add constraint panel_real_release_start_2027 check (approved_at >= timestamptz '2027-01-01 00:00:00+01');
