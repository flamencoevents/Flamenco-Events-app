-- Selected products are catalogue keys, not copied rates. Existing requests keep their old data.
alter table public.commercial_document_requests
 add column service_codes text[] not null default '{}' check (
  cardinality(service_codes) <= 2 and array_position(service_codes, null) is null
  and (cardinality(service_codes)=0 or array_to_string(service_codes, ',') ~ '^[1-4][.][0-9]{1,2}(,[1-4][.][0-9]{1,2})?$')
 );
