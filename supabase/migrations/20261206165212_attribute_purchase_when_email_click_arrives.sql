create or replace function public.record_verbo_email_event(
 p_message_id uuid,p_provider_event_id text,p_event_type text,p_occurred_at timestamptz,
 p_click_url text default null,p_payload jsonb default '{}'::jsonb
) returns boolean language plpgsql security definer set search_path=pg_catalog,public as $$
declare v_inserted_id uuid;
begin
 insert into public.verbo_email_events(message_id,provider_event_id,event_type,occurred_at,click_url,payload)
 values(p_message_id,p_provider_event_id,p_event_type,coalesce(p_occurred_at,now()),p_click_url,coalesce(p_payload,'{}'::jsonb))
 on conflict(provider_event_id) do nothing returning id into v_inserted_id;
 if v_inserted_id is null then return false; end if;
 update public.verbo_email_messages set
  status=case when p_event_type='email.delivered' then 'delivered' when p_event_type='email.bounced' then 'bounced' when p_event_type='email.complained' then 'complained' else status end,
  delivered_at=case when p_event_type='email.delivered' then coalesce(delivered_at,p_occurred_at,now()) else delivered_at end,
  first_opened_at=case when p_event_type='email.opened' then coalesce(first_opened_at,p_occurred_at,now()) else first_opened_at end,
  last_opened_at=case when p_event_type='email.opened' then greatest(coalesce(last_opened_at,'-infinity'::timestamptz),coalesce(p_occurred_at,now())) else last_opened_at end,
  opens_count=opens_count+case when p_event_type='email.opened' then 1 else 0 end,
  first_clicked_at=case when p_event_type='email.clicked' then coalesce(first_clicked_at,p_occurred_at,now()) else first_clicked_at end,
  last_clicked_at=case when p_event_type='email.clicked' then greatest(coalesce(last_clicked_at,'-infinity'::timestamptz),coalesce(p_occurred_at,now())) else last_clicked_at end,
  clicks_count=clicks_count+case when p_event_type='email.clicked' then 1 else 0 end,
  bounced_at=case when p_event_type='email.bounced' then coalesce(bounced_at,p_occurred_at,now()) else bounced_at end,
  complained_at=case when p_event_type='email.complained' then coalesce(complained_at,p_occurred_at,now()) else complained_at end
 where id=p_message_id;
 if p_event_type='email.clicked' then
  with candidates as (
   select distinct on(p.id) p.id purchase_id,m.id message_id,m.campaign_id
   from public.cakto_purchases p
   join public.profiles buyer on buyer.id=p.user_id
   join public.verbo_email_messages m on (m.user_id=p.user_id or lower(m.recipient_email)=lower(buyer.email))
    and m.sent_at<=p.paid_at and m.sent_at>=p.paid_at-interval '30 days'
   join public.verbo_email_events e on e.message_id=m.id and e.event_type='email.clicked' and e.occurred_at<=p.paid_at
   where p.status='approved' and p.paid_at is not null
   order by p.id,e.occurred_at desc,m.sent_at desc
  )
  update public.cakto_purchases p set attributed_email_message_id=c.message_id,attributed_campaign_id=c.campaign_id,attribution_model='last_email_click_30d'
  from candidates c where p.id=c.purchase_id and p.attributed_email_message_id is null;
 end if;
 return true;
end; $$;
revoke all on function public.record_verbo_email_event(uuid,text,text,timestamptz,text,jsonb) from public,anon,authenticated;
grant execute on function public.record_verbo_email_event(uuid,text,text,timestamptz,text,jsonb) to service_role;