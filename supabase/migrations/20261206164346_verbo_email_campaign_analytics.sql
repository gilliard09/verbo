create table if not exists public.verbo_email_campaigns (
 id uuid primary key default gen_random_uuid(),
 campaign_key text not null unique,
 name text not null,
 category text not null check(category in ('boas_vindas','onboarding','educacao','ativacao','recuperacao','conversao','upgrade','promocao','embaixadores','transacional','outros')),
 description text,
 created_at timestamptz not null default now()
);
create table if not exists public.verbo_email_messages (
 id uuid primary key default gen_random_uuid(),
 campaign_id uuid not null references public.verbo_email_campaigns(id) on delete restrict,
 user_id uuid references public.profiles(id) on delete set null,
 recipient_email text not null,
 resend_id text unique,
 subject text,
 status text not null default 'sent' check(status in ('queued','sent','delivered','bounced','complained','failed','unknown')),
 source_function text,
 sent_at timestamptz,
 delivered_at timestamptz,
 first_opened_at timestamptz,
 last_opened_at timestamptz,
 opens_count integer not null default 0,
 first_clicked_at timestamptz,
 last_clicked_at timestamptz,
 clicks_count integer not null default 0,
 bounced_at timestamptz,
 complained_at timestamptz,
 metadata jsonb not null default '{}'::jsonb,
 created_at timestamptz not null default now()
);
create table if not exists public.verbo_email_events (
 id uuid primary key default gen_random_uuid(),
 message_id uuid not null references public.verbo_email_messages(id) on delete cascade,
 provider_event_id text not null unique,
 event_type text not null,
 occurred_at timestamptz not null default now(),
 click_url text,
 payload jsonb not null default '{}'::jsonb,
 created_at timestamptz not null default now()
);
create index if not exists idx_verbo_email_messages_campaign_sent on public.verbo_email_messages(campaign_id,sent_at desc);
create index if not exists idx_verbo_email_messages_user_sent on public.verbo_email_messages(user_id,sent_at desc);
create index if not exists idx_verbo_email_events_message_type on public.verbo_email_events(message_id,event_type);
create index if not exists idx_verbo_email_messages_recipient on public.verbo_email_messages(lower(recipient_email));
alter table public.cakto_purchases
 add column if not exists attributed_email_message_id uuid references public.verbo_email_messages(id) on delete set null,
 add column if not exists attributed_campaign_id uuid references public.verbo_email_campaigns(id) on delete set null,
 add column if not exists attribution_model text;
alter table public.verbo_email_campaigns enable row level security;
alter table public.verbo_email_messages enable row level security;
alter table public.verbo_email_events enable row level security;
create policy "Admins read email campaigns" on public.verbo_email_campaigns for select to authenticated using(exists(select 1 from public.profiles p where p.id=(select auth.uid()) and p.role='admin'));
create policy "Admins read email messages" on public.verbo_email_messages for select to authenticated using(exists(select 1 from public.profiles p where p.id=(select auth.uid()) and p.role='admin'));
create policy "Admins read email events" on public.verbo_email_events for select to authenticated using(exists(select 1 from public.profiles p where p.id=(select auth.uid()) and p.role='admin'));
grant select on public.verbo_email_campaigns,public.verbo_email_messages,public.verbo_email_events to authenticated;
revoke all on public.verbo_email_campaigns,public.verbo_email_messages,public.verbo_email_events from anon;
insert into public.verbo_email_campaigns(campaign_key,name,category,description) values
 ('boas-vindas','Boas-vindas','boas_vindas','Primeiro contato e ativação da conta'),
 ('plus-3d','Apresentação do Verbo Plus · 3 dias','conversao','Oferta enviada após três dias de uso'),
 ('teologia-5d','Conteúdo de teologia · 5 dias','educacao','E-mail educativo com convite para conhecer o Plus'),
 ('dezembro-2026','Campanha de dezembro 2026','promocao','Ofertas Plus anual e vitalício de dezembro'),
 ('black-2026','Black do Verbo 2026','promocao','Campanha encerrada em 30/11/2026'),
 ('sem-classificacao','E-mails sem classificação','outros','Eventos recebidos sem campanha identificada')
on conflict(campaign_key) do update set name=excluded.name,category=excluded.category,description=excluded.description;
insert into public.verbo_email_messages(campaign_id,user_id,recipient_email,resend_id,subject,status,sent_at,source_function,metadata)
select c.id,s.user_id,lower(s.email),s.resend_id,'Condição especial de dezembro: Plus Anual por R$ 147 e Vitalício por R$ 197','sent',s.sent_at,'verbo-december-campaign',jsonb_build_object('legacy_send_id',s.id,'step',s.step,'backfilled',true)
from public.verbo_december_campaign_sends s join public.verbo_email_campaigns c on c.campaign_key='dezembro-2026'
where s.status='sent' and s.resend_id is not null on conflict(resend_id) do nothing;
insert into public.verbo_email_messages(campaign_id,user_id,recipient_email,subject,status,sent_at,source_function,metadata)
select c.id,b.user_id,lower(b.email),'Black do Verbo: Plus vitalício por R$ 97','sent',b.email_abertura_enviado_em,'black-2026-campaign',jsonb_build_object('step','abertura','backfilled',true)
from public.black_2026_campaign b join public.verbo_email_campaigns c on c.campaign_key='black-2026' where b.email_abertura_enviado_em is not null
union all
select c.id,b.user_id,lower(b.email),'Black do Verbo: conheça o Plus','sent',b.email_reforco_enviado_em,'black-2026-campaign',jsonb_build_object('step','reforco','backfilled',true)
from public.black_2026_campaign b join public.verbo_email_campaigns c on c.campaign_key='black-2026' where b.email_reforco_enviado_em is not null
union all
select c.id,b.user_id,lower(b.email),'A oferta Black termina em breve','sent',b.email_penultimo_aviso_enviado_em,'black-2026-campaign',jsonb_build_object('step','penultimo','backfilled',true)
from public.black_2026_campaign b join public.verbo_email_campaigns c on c.campaign_key='black-2026' where b.email_penultimo_aviso_enviado_em is not null
union all
select c.id,b.user_id,lower(b.email),'Últimas horas da Black do Verbo','sent',b.email_ultimo_aviso_enviado_em,'black-2026-campaign',jsonb_build_object('step','ultimo','backfilled',true)
from public.black_2026_campaign b join public.verbo_email_campaigns c on c.campaign_key='black-2026' where b.email_ultimo_aviso_enviado_em is not null;
create or replace function public.attribute_cakto_purchase_to_email()
returns trigger language plpgsql security definer set search_path=pg_catalog,public as $$
declare v_message_id uuid; v_campaign_id uuid;
begin
 if new.status<>'approved' or new.paid_at is null or new.attributed_email_message_id is not null then return new; end if;
 select m.id,m.campaign_id into v_message_id,v_campaign_id
 from public.verbo_email_messages m
 where m.first_clicked_at is not null and m.sent_at<=new.paid_at and m.sent_at>=new.paid_at-interval '30 days'
 and ((new.user_id is not null and m.user_id=new.user_id)
 or (m.user_id is null and lower(m.recipient_email)=lower(coalesce((select p.email from public.profiles p where p.id=new.user_id),''))))
 order by m.last_clicked_at desc nulls last,m.sent_at desc limit 1;
 if v_message_id is not null then
  new.attributed_email_message_id:=v_message_id; new.attributed_campaign_id:=v_campaign_id; new.attribution_model:='last_email_click_30d';
 end if;
 return new;
end; $$;
revoke all on function public.attribute_cakto_purchase_to_email() from public,anon,authenticated;
drop trigger if exists trg_attribute_cakto_purchase_to_email on public.cakto_purchases;
create trigger trg_attribute_cakto_purchase_to_email before insert or update of status,paid_at,user_id on public.cakto_purchases for each row execute function public.attribute_cakto_purchase_to_email();
create or replace view public.verbo_email_campaign_metrics with(security_invoker=true) as
select c.id campaign_id,c.campaign_key,c.name,c.category,count(m.id)::bigint sent,
 count(m.id) filter(where m.delivered_at is not null or m.status='delivered')::bigint delivered,
 count(m.id) filter(where m.first_opened_at is not null)::bigint unique_opens,coalesce(sum(m.opens_count),0)::bigint total_opens,
 count(m.id) filter(where m.first_clicked_at is not null)::bigint unique_clicks,coalesce(sum(m.clicks_count),0)::bigint total_clicks,
 count(distinct p.id) filter(where p.status='approved')::bigint conversions,
 coalesce(sum(p.amount) filter(where p.status='approved'),0)::numeric revenue,
 case when count(m.id) filter(where m.delivered_at is not null or m.status='delivered')>0 then round(100.0*count(m.id) filter(where m.first_clicked_at is not null)/count(m.id) filter(where m.delivered_at is not null or m.status='delivered'),2) else 0 end click_rate,
 case when count(m.id)>0 then round(100.0*count(distinct p.id) filter(where p.status='approved')/count(m.id),2) else 0 end conversion_rate
from public.verbo_email_campaigns c left join public.verbo_email_messages m on m.campaign_id=c.id
left join public.cakto_purchases p on p.attributed_campaign_id=c.id and p.attributed_email_message_id=m.id
group by c.id,c.campaign_key,c.name,c.category;
grant select on public.verbo_email_campaign_metrics to authenticated;
