create table if not exists public.ambassador_applications (
 id uuid primary key default gen_random_uuid(), full_name text not null, email text not null,
 instagram text, audience_size text, niche text, motivation text,
 status text not null default 'pending' check(status in ('pending','approved','rejected')),
 created_at timestamptz not null default now()
);
create table if not exists public.ambassadors (
 id uuid primary key default gen_random_uuid(), user_id uuid unique references public.profiles(id) on delete set null,
 full_name text not null, email text not null, slug text not null unique,
 status text not null default 'active' check(status in ('active','paused','ended')),
 starts_at timestamptz not null default now(), ends_at timestamptz,
 commission_type text not null default 'none' check(commission_type in ('none','one_time','recurring')),
 commission_rate numeric(5,2) not null default 0 check(commission_rate between 0 and 100),
 created_at timestamptz not null default now()
);
create table if not exists public.ambassador_clicks (
 id uuid primary key default gen_random_uuid(), ambassador_id uuid not null references public.ambassadors(id) on delete cascade,
 visitor_id uuid not null, first_clicked_at timestamptz not null default now(),
 last_clicked_at timestamptz not null default now(), unique(ambassador_id,visitor_id)
);
create table if not exists public.ambassador_referrals (
 user_id uuid primary key references public.profiles(id) on delete cascade,
 ambassador_id uuid not null references public.ambassadors(id) on delete restrict,
 attributed_at timestamptz not null default now()
);
create table if not exists public.ambassador_entitlements (
 id uuid primary key default gen_random_uuid(), ambassador_id uuid not null references public.ambassadors(id) on delete cascade,
 user_id uuid not null references public.profiles(id) on delete cascade,
 status text not null default 'active' check(status in ('active','revoked')),
 starts_at timestamptz not null default now(), ends_at timestamptz, created_at timestamptz not null default now(),
 unique(user_id)
);
create index if not exists idx_ambassador_clicks_ambassador on public.ambassador_clicks(ambassador_id);
create index if not exists idx_ambassador_referrals_ambassador on public.ambassador_referrals(ambassador_id);
create index if not exists idx_ambassador_entitlements_user on public.ambassador_entitlements(user_id,status,ends_at);
alter table public.ambassador_applications enable row level security;
alter table public.ambassadors enable row level security;
alter table public.ambassador_clicks enable row level security;
alter table public.ambassador_referrals enable row level security;
alter table public.ambassador_entitlements enable row level security;
create policy "Public can apply to ambassador program" on public.ambassador_applications for insert to anon,authenticated with check(length(trim(full_name)) between 2 and 120 and length(trim(email))<=254);
create policy "Admins manage ambassador applications" on public.ambassador_applications for all to authenticated using(exists(select 1 from public.profiles p where p.id=(select auth.uid()) and p.role='admin')) with check(exists(select 1 from public.profiles p where p.id=(select auth.uid()) and p.role='admin'));
create policy "Admins manage ambassadors" on public.ambassadors for all to authenticated using(exists(select 1 from public.profiles p where p.id=(select auth.uid()) and p.role='admin')) with check(exists(select 1 from public.profiles p where p.id=(select auth.uid()) and p.role='admin'));
create policy "Ambassadors read own record" on public.ambassadors for select to authenticated using(user_id=(select auth.uid()));
create policy "Ambassadors read own clicks" on public.ambassador_clicks for select to authenticated using(exists(select 1 from public.ambassadors a where a.id=ambassador_id and a.user_id=(select auth.uid())));
create policy "Admins read all clicks" on public.ambassador_clicks for select to authenticated using(exists(select 1 from public.profiles p where p.id=(select auth.uid()) and p.role='admin'));
create policy "Ambassadors read own referrals" on public.ambassador_referrals for select to authenticated using(exists(select 1 from public.ambassadors a where a.id=ambassador_id and a.user_id=(select auth.uid())));
create policy "Admins read all referrals" on public.ambassador_referrals for select to authenticated using(exists(select 1 from public.profiles p where p.id=(select auth.uid()) and p.role='admin'));
create policy "Users read own ambassador entitlement" on public.ambassador_entitlements for select to authenticated using(user_id=(select auth.uid()));
create policy "Admins manage ambassador entitlements" on public.ambassador_entitlements for all to authenticated using(exists(select 1 from public.profiles p where p.id=(select auth.uid()) and p.role='admin')) with check(exists(select 1 from public.profiles p where p.id=(select auth.uid()) and p.role='admin'));
grant insert on public.ambassador_applications to anon,authenticated;
grant select,insert,update,delete on public.ambassadors,public.ambassador_entitlements to authenticated;
grant select on public.ambassador_clicks,public.ambassador_referrals to authenticated;
grant select,update,delete on public.ambassador_applications to authenticated;
create or replace function public.register_ambassador_click(p_slug text,p_visitor_id uuid)
returns boolean language plpgsql security definer set search_path=pg_catalog,public as $$
declare v_id uuid;
begin
 if p_slug is null or length(p_slug)>80 or p_visitor_id is null then return false; end if;
 select id into v_id from public.ambassadors where slug=lower(trim(p_slug)) and status='active' and starts_at<=now() and (ends_at is null or ends_at>now()) limit 1;
 if v_id is null then return false; end if;
 insert into public.ambassador_clicks(ambassador_id,visitor_id) values(v_id,p_visitor_id)
 on conflict(ambassador_id,visitor_id) do update set last_clicked_at=now();
 return true;
end; $$;
revoke all on function public.register_ambassador_click(text,uuid) from public;
grant execute on function public.register_ambassador_click(text,uuid) to anon,authenticated;
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path=pg_catalog,public as $$
declare v_ambassador_id uuid; v_slug text;
begin
 insert into public.profiles(id,email,full_name,plano)
 values(new.id,new.email,coalesce(new.raw_user_meta_data->>'full_name',split_part(new.email,'@',1)),'gratuito')
 on conflict(id) do nothing;
 v_slug:=lower(trim(coalesce(new.raw_user_meta_data->>'ambassador_referral_code','')));
 if v_slug<>'' then
  select id into v_ambassador_id from public.ambassadors where slug=v_slug and status='active' and starts_at<=now() and (ends_at is null or ends_at>now()) limit 1;
  if v_ambassador_id is not null then insert into public.ambassador_referrals(user_id,ambassador_id) values(new.id,v_ambassador_id) on conflict(user_id) do nothing; end if;
 end if;
 return new;
exception when others then raise log 'Erro ao criar profile/atribuição de embaixador para %: %',new.id,sqlerrm; return new;
end; $$;
create or replace function public.link_ambassador_by_email()
returns trigger language plpgsql security definer set search_path=pg_catalog,public as $$
begin
 update public.ambassadors set user_id=new.id where user_id is null and lower(email)=lower(new.email) and status='active';
 return new;
end; $$;
create trigger trg_link_ambassador_by_email after insert on public.profiles for each row execute function public.link_ambassador_by_email();
create or replace function public.check_limite_sermoes()
returns trigger language plpgsql security definer set search_path=pg_catalog,public as $$
declare v_total integer; v_plano text; v_expira_em timestamptz; v_limite integer; v_embaixador boolean;
begin
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(new.user_id::text,0));
 if exists(select 1 from public.sermoes s where s.id=new.id and s.user_id=new.user_id) then return new; end if;
 select p.plano,p.plano_expira_em into v_plano,v_expira_em from public.profiles p where p.id=new.user_id;
 if v_expira_em is not null and v_expira_em<=now() then v_plano:='gratuito'; end if;
 select exists(select 1 from public.ambassador_entitlements e where e.user_id=new.user_id and e.status='active' and e.starts_at<=now() and (e.ends_at is null or e.ends_at>now())) into v_embaixador;
 v_limite:=case when v_plano='plus' or v_embaixador then null when v_plano in ('essencial','fundador') then 20 else 3 end;
 if v_limite is null then return new; end if;
 select count(*) into v_total from public.sermoes s where s.user_id=new.user_id;
 if v_total>=v_limite then raise exception 'Limite de % sermões do plano % atingido. Faça upgrade para continuar.',v_limite,coalesce(v_plano,'gratuito') using errcode='P0001'; end if;
 return new;
end; $$;
