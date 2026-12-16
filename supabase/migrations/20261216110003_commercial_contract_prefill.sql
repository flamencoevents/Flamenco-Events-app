-- Draft dependency: the sealed Panel PDF registry must be deployed first.
-- Read-only. Never looks up a quote using client names or the display number alone.
create function public.commercial_contract_prefill(p_source_key text)
returns jsonb language plpgsql stable security definer set search_path=''
as $fn$
declare q record; spec jsonb; billing text; notes text;
begin
 if auth.uid() is null or not app_private.is_staff() then
  raise exception 'Staff access required' using errcode='42501';
 end if;
 if p_source_key is null or p_source_key !~ '^[0-9]{5,7}-v[1-9][0-9]?$' then return null; end if;
 select f.quote_number,f.revision,f.venue,f.event_date,z.snapshot into q
 from public.fe_quote_followups f
 join app_private.panel_quote_issue z on z.registered_source_key=f.source_key
 where f.source_key=p_source_key and f.source_key=f.quote_number||'-v'||f.revision
 and f.brand='FLAMENCO_EVENTS' and not f.is_test and f.commercial_status='CONFIRMADO'
 and f.sent_at is not null and f.generated_at is not null and f.contract_requested_at is null
 and z.registered_pdf_created_at=f.generated_at
 and f.pdf_url='https://drive.google.com/file/d/'||z.registered_pdf_file_id||'/view';
 if not found or q.event_date is null or length(trim(coalesce(q.venue,''))) not between 1 and 200
 or q.snapshot->>'event_date' is distinct from q.event_date::text
 or q.snapshot->>'venue' is distinct from q.venue
 or length(trim(coalesce(q.snapshot->>'event_description',''))) not between 1 and 5000 then return null; end if;
 notes:=split_part(q.snapshot->>'request_notes',chr(10),1);
 if left(coalesce(notes,''),17)<>'FE_QUOTE_SPEC_V1 ' then return null; end if;
 begin spec:=substring(notes from 18)::jsonb; exception when invalid_text_representation then return null; end;
 if spec->>'mode' is distinct from 'bundle' or jsonb_typeof(spec->'lines') is distinct from 'array' then return null; end if;
 if jsonb_array_length(spec->'lines') not between 1 and 3 then return null; end if;
 billing:=spec#>>'{billing,mode}';
 if billing is null or billing not in ('individual_full_invoice','individual_reservation','business_full_invoice') then return null; end if;
 return jsonb_build_object('source_key',p_source_key,'quote_number',q.quote_number,'revision',q.revision,
  'event_date',q.event_date,'venue',q.venue,'service',q.snapshot->>'event_description',
  'service_count',jsonb_array_length(spec->'lines'),'billing_mode',billing);
end;
$fn$;
revoke all on function public.commercial_contract_prefill(text) from public,anon;
grant execute on function public.commercial_contract_prefill(text) to authenticated;
