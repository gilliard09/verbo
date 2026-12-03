-- Preserve retention metrics and automatically grant the pilot Plus benefit
-- when an already-approved ambassador later creates their Verbo profile.
create or replace function public.get_ambassador_metrics(p_ambassador_id uuid default null)
returns jsonb language plpgsql security definer set search_path=pg_catalog,public as $$
declare v_ambassador uuid; v_is_admin boolean; v_all boolean:=false; v_result jsonb;
begin
 if auth.uid() is null then raise exception 'Autenticação necessária'; end if;
 select exists(select 1 from public.profiles p where p.id=auth.uid() and p.role='admin') into v_is_admin;
 if v_is_admin then v_ambassador:=p_ambassador_id; v_all:=p_ambassador_id is null;
 else
  select id into v_ambassador from public.ambassadors where user_id=auth.uid() and status='active' limit 1;
  if v_ambassador is null or (p_ambassador_id is not null and p_ambassador_id<>v_ambassador) then raise exception 'Acesso não autorizado'; end if;
 end if;
 select jsonb_build_object(
  'clicks',(select count(distinct c.visitor_id) from public.ambassador_clicks c where v_all or c.ambassador_id=v_ambassador),
  'signups',(select count(*) from public.ambassador_referrals r where v_all or r.ambassador_id=v_ambassador),
  'first_sermons',(select count(distinct r.user_id) from public.ambassador_referrals r where (v_all or r.ambassador_id=v_ambassador) and exists(select 1 from public.sermoes s where s.user_id=r.user_id)),
  'subscribers',(select count(distinct r.user_id) from public.ambassador_referrals r join public.cakto_purchases cp on cp.user_id=r.user_id where (v_all or r.ambassador_id=v_ambassador) and cp.status='approved' and cp.plan in ('essencial','fundador','plus','plus_vitalicio')),
  'revenue',(select coalesce(sum(cp.amount),0) from public.ambassador_referrals r join public.cakto_purchases cp on cp.user_id=r.user_id where (v_all or r.ambassador_id=v_ambassador) and cp.status='approved' and cp.plan in ('essencial','fundador','plus','plus_vitalicio')),
  'retention_30d',coalesce((select round(100.0*count(*) filter(where exists(select 1 from public.events e where e.user_id=r.user_id and e.created_at>=p.created_at+interval '30 days' and e.created_at<p.created_at+interval '37 days'))/nullif(count(*) filter(where p.created_at<=now()-interval '30 days'),0),1) from public.ambassador_referrals r join public.profiles p on p.id=r.user_id where (v_all or r.ambassador_id=v_ambassador)),0),
  'retention_60d',coalesce((select round(100.0*count(*) filter(where exists(select 1 from public.events e where e.user_id=r.user_id and e.created_at>=p.created_at+interval '60 days' and e.created_at<p.created_at+interval '67 days'))/nullif(count(*) filter(where p.created_at<=now()-interval '60 days'),0),1) from public.ambassador_referrals r join public.profiles p on p.id=r.user_id where (v_all or r.ambassador_id=v_ambassador)),0)
 ) into v_result;
 return coalesce(v_result,'{}'::jsonb);
end; $$;

create or replace function public.link_ambassador_by_email()
returns trigger language plpgsql security definer set search_path=pg_catalog,public as $$
declare v_ambassador_id uuid; v_ends_at timestamptz;
begin
 update public.ambassadors set user_id=new.id
  where user_id is null and lower(email)=lower(new.email) and status='active'
  returning id,ends_at into v_ambassador_id,v_ends_at;
 if v_ambassador_id is not null then
  insert into public.ambassador_entitlements(ambassador_id,user_id,status,starts_at,ends_at)
  values(v_ambassador_id,new.id,'active',now(),v_ends_at)
  on conflict(user_id) do update set ambassador_id=excluded.ambassador_id,status='active',starts_at=excluded.starts_at,ends_at=excluded.ends_at;
 end if;
 return new;
end; $$;