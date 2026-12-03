create or replace function public.get_ambassador_metrics(p_ambassador_id uuid default null)
returns jsonb language plpgsql security definer set search_path=pg_catalog,public as $$
declare v_ambassador uuid; v_is_admin boolean; v_result jsonb;
begin
 if auth.uid() is null then raise exception 'Autenticação necessária'; end if;
 select exists(select 1 from public.profiles p where p.id=auth.uid() and p.role='admin') into v_is_admin;
 if v_is_admin then v_ambassador:=p_ambassador_id;
 else
  select id into v_ambassador from public.ambassadors where user_id=auth.uid() and status='active' limit 1;
  if v_ambassador is null or (p_ambassador_id is not null and p_ambassador_id<>v_ambassador) then raise exception 'Acesso não autorizado'; end if;
 end if;
 if v_ambassador is null then
  select jsonb_build_object('clicks',coalesce(sum(x.clicks),0),'signups',coalesce(sum(x.signups),0),'first_sermons',coalesce(sum(x.first_sermons),0),'subscribers',coalesce(sum(x.subscribers),0),'revenue',coalesce(sum(x.revenue),0)) into v_result
  from (select a.id,
    (select count(distinct c.visitor_id) from public.ambassador_clicks c where c.ambassador_id=a.id) clicks,
    (select count(*) from public.ambassador_referrals r where r.ambassador_id=a.id) signups,
    (select count(distinct r.user_id) from public.ambassador_referrals r where r.ambassador_id=a.id and exists(select 1 from public.sermoes s where s.user_id=r.user_id)) first_sermons,
    (select count(distinct r.user_id) from public.ambassador_referrals r join public.subscriptions s on s.user_id=r.user_id where r.ambassador_id=a.id and s.status='active') subscribers,
    (select coalesce(sum(s.price),0) from public.ambassador_referrals r join public.subscriptions s on s.user_id=r.user_id where r.ambassador_id=a.id and s.status='active') revenue
    from public.ambassadors a) x;
 else
  select jsonb_build_object(
   'clicks',(select count(distinct visitor_id) from public.ambassador_clicks where ambassador_id=v_ambassador),
   'signups',(select count(*) from public.ambassador_referrals where ambassador_id=v_ambassador),
   'first_sermons',(select count(distinct r.user_id) from public.ambassador_referrals r where r.ambassador_id=v_ambassador and exists(select 1 from public.sermoes s where s.user_id=r.user_id)),
   'subscribers',(select count(distinct r.user_id) from public.ambassador_referrals r join public.subscriptions s on s.user_id=r.user_id where r.ambassador_id=v_ambassador and s.status='active'),
   'revenue',(select coalesce(sum(s.price),0) from public.ambassador_referrals r join public.subscriptions s on s.user_id=r.user_id where r.ambassador_id=v_ambassador and s.status='active')
  ) into v_result;
 end if;
 return coalesce(v_result,'{}'::jsonb);
end; $$;
revoke all on function public.get_ambassador_metrics(uuid) from public;
grant execute on function public.get_ambassador_metrics(uuid) to authenticated;