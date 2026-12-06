create index if not exists idx_cakto_purchases_attributed_campaign on public.cakto_purchases(attributed_campaign_id) where attributed_campaign_id is not null;
create index if not exists idx_cakto_purchases_attributed_message on public.cakto_purchases(attributed_email_message_id) where attributed_email_message_id is not null;
