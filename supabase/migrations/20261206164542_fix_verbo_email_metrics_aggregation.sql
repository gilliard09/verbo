create or replace view public.verbo_email_campaign_metrics
with (security_invoker = true) as
with message_stats as (
 select campaign_id,count(*)::bigint sent,
 count(*) filter(where delivered_at is not null or status='delivered')::bigint delivered,
 count(*) filter(where first_opened_at is not null)::bigint unique_opens,
 coalesce(sum(opens_count),0)::bigint total_opens,
 count(*) filter(where first_clicked_at is not null)::bigint unique_clicks,
 coalesce(sum(clicks_count),0)::bigint total_clicks
 from public.verbo_email_messages group by campaign_id
),purchase_stats as (
 select attributed_campaign_id campaign_id,count(*) filter(where status='approved')::bigint conversions,
 coalesce(sum(amount) filter(where status='approved'),0)::numeric revenue
 from public.cakto_purchases where attributed_campaign_id is not null group by attributed_campaign_id
)
select c.id campaign_id,c.campaign_key,c.name,c.category,coalesce(ms.sent,0)::bigint sent,
 coalesce(ms.delivered,0)::bigint delivered,coalesce(ms.unique_opens,0)::bigint unique_opens,
 coalesce(ms.total_opens,0)::bigint total_opens,coalesce(ms.unique_clicks,0)::bigint unique_clicks,
 coalesce(ms.total_clicks,0)::bigint total_clicks,coalesce(ps.conversions,0)::bigint conversions,
 coalesce(ps.revenue,0)::numeric revenue,
 case when coalesce(ms.delivered,0)>0 then round(100.0*coalesce(ms.unique_clicks,0)/ms.delivered,2) else 0 end click_rate,
 case when coalesce(ms.sent,0)>0 then round(100.0*coalesce(ps.conversions,0)/ms.sent,2) else 0 end conversion_rate
from public.verbo_email_campaigns c left join message_stats ms on ms.campaign_id=c.id
left join purchase_stats ps on ps.campaign_id=c.id;
