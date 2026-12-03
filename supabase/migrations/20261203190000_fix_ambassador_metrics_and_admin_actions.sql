-- Correct ambassador metrics and add atomic admin controls.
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
  'revenue',(select coalesce(sum(cp.amount),0) from public.ambassador_referrals r join public.cakto_purchases cp on cp.user_id=r.user_id where (v_all or r.ambassador_id=v_ambassador) and cp.status='approved' and cp.plan in ('essencial','fundador','plus','plus_vitalicio'))
 ) into v_result;
 return coalesce(v_result,'{}'::jsonb);
end; $$;

create or replace function public.admin_approve_ambassador_application(p_application_id uuid)
returns jsonb language plpgsql security definer set search_path=pg_catalog,public as $$
declare v_app public.ambassador_applications%rowtype; v_profile_id uuid; v_ambassador_id uuid; v_slug text;
begin
 if auth.uid() is null or not exists(select 1 from public.profiles p where p.id=auth.uid() and p.role='admin') then raise exception 'Acesso não autorizado'; end if;
 select * into v_app from public.ambassador_applications where id=p_application_id for update;
 if not found then raise exception 'Candidatura não encontrada'; end if;
 if v_app.status<>'pending' then raise exception 'Esta candidatura já foi processada'; end if;
 select id into v_profile_id from public.profiles where lower(email)=lower(v_app.email) limit 1;
 v_slug:=trim(both '-' from regexp_replace(lower(coalesce(nullif(v_app.instagram,''),v_app.full_name)),'[^a-z0-9]+','-','g'));
 if v_slug='' then v_slug:='embaixador'; end if; v_slug:=left(v_slug,38);
 if exists(select 1 from public.ambassadors where slug=v_slug) then v_slug:=v_slug||'-'||substr(replace(gen_random_uuid()::text,'-',''),1,8); end if;
 insert into public.ambassadors(full_name,email,slug,user_id,status,ends_at) values(v_app.full_name,lower(v_app.email),v_slug,v_profile_id,'active',now()+interval '90 days') returning id into v_ambassador_id;
 update public.ambassador_applications set status='approved' where id=p_application_id;
 if v_profile_id is not null then
  insert into public.ambassador_entitlements(ambassador_id,user_id,status,starts_at,ends_at) values(v_ambassador_id,v_profile_id,'active',now(),now()+interval '90 days')
  on conflict(user_id) do update set ambassador_id=excluded.ambassador_id,status='active',starts_at=excluded.starts_at,ends_at=excluded.ends_at;
 end if;
 return jsonb_build_object('success',true,'ambassador_id',v_ambassador_id,'plus_granted',v_profile_id is not null,'slug',v_slug);
end; $$;

create or replace function public.admin_set_ambassador_plus(p_ambassador_id uuid,p_enabled boolean)
returns jsonb language plpgsql security definer set search_path=pg_catalog,public as $$
declare v_ambassador public.ambassadors%rowtype; v_user_id uuid;
begin
 if auth.uid() is null or not exists(select 1 from public.profiles p where p.id=auth.uid() and p.role='admin') then raise exception 'Acesso não autorizado'; end if;
 select * into v_ambassador from public.ambassadors where id=p_ambassador_id for update;
 if not found then raise exception 'Embaixador não encontrado'; end if;
 if p_enabled then
  if v_ambassador.status<>'active' then raise exception 'Reative a participação antes de liberar o Plus'; end if;
  select p.id into v_user_id from public.profiles p where p.id=v_ambassador.user_id or lower(p.email)=lower(v_ambassador.email) order by (p.id=v_ambassador.user_id) desc limit 1;
  if v_user_id is null then raise exception 'A conta Verbo precisa existir com este e-mail'; end if;
  update public.ambassadors set user_id=v_user_id where id=p_ambassador_id;
  insert into public.ambassador_entitlements(ambassador_id,user_id,status,starts_at,ends_at) values(p_ambassador_id,v_user_id,'active',now(),v_ambassador.ends_at)
  on conflict(user_id) do update set ambassador_id=excluded.ambassador_id,status='active',starts_at=excluded.starts_at,ends_at=excluded.ends_at;
 else
  update public.ambassador_entitlements set status='revoked' where ambassador_id=p_ambassador_id;
 end if;
 return jsonb_build_object('success',true,'enabled',p_enabled);
end; $$;

create or replace function public.admin_set_ambassador_status(p_ambassador_id uuid,p_status text)
returns jsonb language plpgsql security definer set search_path=pg_catalog,public as $$
begin
 if auth.uid() is null or not exists(select 1 from public.profiles p where p.id=auth.uid() and p.role='admin') then raise exception 'Acesso não autorizado'; end if;
 if p_status not in ('active','paused','ended') then raise exception 'Status inválido'; end if;
 update public.ambassadors set status=p_status where id=p_ambassador_id;
 if not found then raise exception 'Embaixador não encontrado'; end if;
 if p_status<>'active' then update public.ambassador_entitlements set status='revoked' where ambassador_id=p_ambassador_id; end if;
 return jsonb_build_object('success',true,'status',p_status);
end; $$;

revoke all on function public.get_ambassador_metrics(uuid) from public,anon;
revoke all on function public.admin_approve_ambassador_application(uuid) from public,anon;
revoke all on function public.admin_set_ambassador_plus(uuid,boolean) from public,anon;
revoke all on function public.admin_set_ambassador_status(uuid,text) from public,anon;
grant execute on function public.get_ambassador_metrics(uuid) to authenticated;
grant execute on function public.admin_approve_ambassador_application(uuid) to authenticated;
grant execute on function public.admin_set_ambassador_plus(uuid,boolean) to authenticated;
grant execute on function public.admin_set_ambassador_status(uuid,text) to authenticated;
