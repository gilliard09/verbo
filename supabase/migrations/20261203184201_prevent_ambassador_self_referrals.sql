create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path=pg_catalog,public as $$
declare v_ambassador_id uuid; v_slug text;
begin
 insert into public.profiles(id,email,full_name,plano)
 values(new.id,new.email,coalesce(new.raw_user_meta_data->>'full_name',split_part(new.email,'@',1)),'gratuito')
 on conflict(id) do nothing;
 v_slug:=lower(trim(coalesce(new.raw_user_meta_data->>'ambassador_referral_code','')));
 if v_slug<>'' then
  select id into v_ambassador_id from public.ambassadors
   where slug=v_slug and status='active' and starts_at<=now()
     and (ends_at is null or ends_at>now()) and lower(email)<>lower(coalesce(new.email,''))
   limit 1;
  if v_ambassador_id is not null then
   insert into public.ambassador_referrals(user_id,ambassador_id)
   values(new.id,v_ambassador_id) on conflict(user_id) do nothing;
  end if;
 end if;
 return new;
exception when others then
 raise log 'Erro ao criar profile/atribuição de embaixador para %: %',new.id,sqlerrm;
 return new;
end; $$;
revoke all on function public.handle_new_user() from public,anon,authenticated;