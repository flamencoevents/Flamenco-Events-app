-- Draft for review, not applied. Update the validator in ingest-quote-followup first,
-- followed by this migration, before deploying the writer in Apps Script.
alter table public.fe_quote_followups
 drop constraint fe_quote_followups_reminder_status_check,
 add constraint fe_quote_followups_reminder_status_check
 check (reminder_status in (
 'PENDIENTE','ENVIANDO','ENVIADO_A_AZAHARA','REVISAR_FECHA',
 'REVISAR_ENVIO','EVENTO_PASADO','NO_PROGRAMADO'
 )) not valid;
alter table public.fe_quote_followups validate constraint fe_quote_followups_reminder_status_check;
