-- A saved request has one intake channel. Historical requests retain their existing workflow.
alter table public.commercial_document_requests add column direct_pdf boolean not null default false;
