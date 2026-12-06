insert into public.verbo_email_messages(campaign_id,user_id,recipient_email,subject,status,sent_at,source_function,metadata)
select c.id,p.id,lower(p.email),'Você já percebeu isso em Gênesis 3?','sent',p.email_teologia_5d_enviado_em,'email-teologia-5d',
 jsonb_build_object('backfilled',true,'source','profiles.email_teologia_5d_enviado_em')
from public.profiles p
join public.verbo_email_campaigns c on c.campaign_key='teologia-5d'
where p.email_teologia_5d_enviado is true and p.email_teologia_5d_enviado_em is not null and p.email is not null
and not exists (
 select 1 from public.verbo_email_messages m
 where m.campaign_id=c.id and m.user_id=p.id and m.sent_at=p.email_teologia_5d_enviado_em
);