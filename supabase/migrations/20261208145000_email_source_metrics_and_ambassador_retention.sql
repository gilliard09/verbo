create or replace view public.verbo_email_campaign_source_metrics
with (security_invoker = true)
as
with classified_messages as (
  select
    m.id,m.campaign_id,m.source_function,m.status,m.sent_at,m.delivered_at,
    m.first_opened_at,m.opens_count,m.first_clicked_at,m.clicks_count,m.metadata,
    case
      when coalesce(m.metadata->>'backfilled','false')='true'
        or coalesce(m.metadata->>'sent_at_unknown','false')='true'
        or coalesce(m.metadata ? 'legacy_send_id',false)
      then 'historico' else 'tempo_real'
    end as tracking_type
  from public.verbo_email_messages m
),
message_stats as (
  select campaign_id,source_function,tracking_type,
    count(*) as sent,
    count(*) filter(where delivered_at is not null or status='delivered') as delivered,
    count(*) filter(where first_opened_at is not null) as unique_opens,
    coalesce(sum(opens_count),0) as total_opens,
    count(*) filter(where first_clicked_at is not null) as unique_clicks,
    coalesce(sum(clicks_count),0) as total_clicks,
    count(*) filter(where sent_at is null or coalesce(metadata->>'sent_at_unknown','false')='true') as sent_at_unknown
  from classified_messages
  group by campaign_id,source_function,tracking_type
),
purchase_stats as (
  select cm.campaign_id,cm.source_function,cm.tracking_type,
    count(distinct p.id) filter(where p.status='approved') as conversions,
    coalesce(sum(p.amount) filter(where p.status='approved'),0) as revenue
  from public.cakto_purchases p
  join classified_messages cm on cm.id=p.attributed_email_message_id
  group by cm.campaign_id,cm.source_function,cm.tracking_type
)
select c.id as campaign_id,c.campaign_key,c.name,c.category,
  ms.source_function,ms.tracking_type,ms.sent,ms.delivered,ms.unique_opens,ms.total_opens,
  ms.unique_clicks,ms.total_clicks,coalesce(ps.conversions,0) as conversions,
  coalesce(ps.revenue,0) as revenue,ms.sent_at_unknown,
  case when ms.delivered>0 then round(100.0*ms.unique_clicks/ms.delivered,2) else 0 end as click_rate,
  case when ms.sent>0 then round(100.0*coalesce(ps.conversions,0)/ms.sent,2) else 0 end as conversion_rate
from message_stats ms
left join public.verbo_email_campaigns c on c.id=ms.campaign_id
left join purchase_stats ps
  on ps.campaign_id is not distinct from ms.campaign_id
  and ps.source_function is not distinct from ms.source_function
  and ps.tracking_type=ms.tracking_type;

grant select on public.verbo_email_campaign_source_metrics to authenticated;

create or replace function public.get_ambassador_metrics(p_ambassador_id uuid default null)
returns jsonb language plpgsql security definer set search_path=pg_catalog,public
as $$
declare v_ambassador uuid; v_is_admin boolean; v_all boolean:=false; v_result jsonb;
begin
  if auth.uid() is null then raise exception 'Autenticação necessária'; end if;
  select exists(select 1 from public.profiles p where p.id=auth.uid() and p.role='admin') into v_is_admin;
  if v_is_admin then
    v_ambassador:=p_ambassador_id; v_all:=p_ambassador_id is null;
  else
    select id into v_ambassador from public.ambassadors where user_id=auth.uid() limit 1;
    if v_ambassador is null or (p_ambassador_id is not null and p_ambassador_id<>v_ambassador) then
      raise exception 'Acesso não autorizado';
    end if;
  end if;

  select jsonb_build_object(
    'clicks',(select count(distinct c.visitor_id) from public.ambassador_clicks c where v_all or c.ambassador_id=v_ambassador),
    'signups',(select count(*) from public.ambassador_referrals r where v_all or r.ambassador_id=v_ambassador),
    'first_sermons',(select count(distinct r.user_id) from public.ambassador_referrals r where (v_all or r.ambassador_id=v_ambassador) and exists(select 1 from public.sermoes s where s.user_id=r.user_id)),
    'subscribers',(select count(distinct r.user_id) from public.ambassador_referrals r join public.cakto_purchases cp on cp.user_id=r.user_id where (v_all or r.ambassador_id=v_ambassador) and cp.status='approved' and cp.plan in ('essencial','fundador','plus','plus_vitalicio')),
    'revenue',(select coalesce(sum(cp.amount),0) from public.ambassador_referrals r join public.cakto_purchases cp on cp.user_id=r.user_id where (v_all or r.ambassador_id=v_ambassador) and cp.status='approved' and cp.plan in ('essencial','fundador','plus','plus_vitalicio')),
    'retention_30d',(select case when count(*) filter(where p.created_at<=now()-interval '30 days')=0 then null else round(100.0*count(*) filter(where p.created_at<=now()-interval '30 days' and exists(select 1 from public.events e where e.user_id=r.user_id and e.created_at>=p.created_at+interval '30 days' and e.created_at<p.created_at+interval '37 days'))/nullif(count(*) filter(where p.created_at<=now()-interval '30 days'),0),1) end from public.ambassador_referrals r join public.profiles p on p.id=r.user_id where v_all or r.ambassador_id=v_ambassador),
    'retention_30d_eligible',(select count(*) from public.ambassador_referrals r join public.profiles p on p.id=r.user_id where (v_all or r.ambassador_id=v_ambassador) and p.created_at<=now()-interval '30 days'),
    'retention_60d',(select case when count(*) filter(where p.created_at<=now()-interval '60 days')=0 then null else round(100.0*count(*) filter(where p.created_at<=now()-interval '60 days' and exists(select 1 from public.events e where e.user_id=r.user_id and e.created_at>=p.created_at+interval '60 days' and e.created_at<p.created_at+interval '67 days'))/nullif(count(*) filter(where p.created_at<=now()-interval '60 days'),0),1) end from public.ambassador_referrals r join public.profiles p on p.id=r.user_id where v_all or r.ambassador_id=v_ambassador),
    'retention_60d_eligible',(select count(*) from public.ambassador_referrals r join public.profiles p on p.id=r.user_id where (v_all or r.ambassador_id=v_ambassador) and p.created_at<=now()-interval '60 days')
  ) into v_result;
  return coalesce(v_result,'{}'::jsonb);
end;
$$;

revoke all on function public.get_ambassador_metrics(uuid) from public,anon;
grant execute on function public.get_ambassador_metrics(uuid) to authenticated;
