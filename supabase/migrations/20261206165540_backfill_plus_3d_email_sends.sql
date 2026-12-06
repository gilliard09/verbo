insert into public.verbo_email_messages(campaign_id,user_id,recipient_email,subject,status,sent_at,source_function,metadata)
select c.id,p.id,lower(p.email),'Você já conhece o Verbo Plus?','sent',null,'email-plus-3d',
 jsonb_build_object('backfilled',true,'sent_at_unknown',true,'source','profiles.email_plus_3d_enviado')
from public.profiles p
join public.verbo_email_campaigns c on c.campaign_key='plus-3d'
where p.email_plus_3d_enviado is true and p.email is not null
and not exists (
 select 1 from public.verbo_email_messages m
 where m.campaign_id=c.id and m.user_id=p.id and m.source_function='email-plus-3d'
);