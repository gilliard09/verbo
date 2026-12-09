-- WhatsApp consent foundation. This migration is intentionally staged in Git only.
-- It does not connect an Evolution instance or enqueue/send messages.

create table if not exists public.whatsapp_contacts (
  user_id uuid primary key references auth.users(id) on delete cascade,
  phone_e164 text not null,
  marketing_opt_in boolean not null default false,
  consent_version text,
  source text not null default 'profile',
  consented_at timestamptz,
  revoked_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint whatsapp_contacts_phone_e164_check
    check (phone_e164 ~ '^\+[1-9][0-9]{7,14}$'),
  constraint whatsapp_contacts_consent_state_check
    check (not marketing_opt_in or (consented_at is not null and revoked_at is null))
);

create table if not exists public.whatsapp_consent_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  phone_e164 text not null,
  purpose text not null default 'marketing' check (purpose = 'marketing'),
  action text not null check (action in ('granted', 'revoked')),
  consent_version text not null,
  source text not null,
  occurred_at timestamptz not null default now(),
  constraint whatsapp_consent_events_phone_e164_check
    check (phone_e164 ~ '^\+[1-9][0-9]{7,14}$')
);

create index if not exists whatsapp_contacts_marketing_opt_in_idx
  on public.whatsapp_contacts (marketing_opt_in, updated_at desc);

create index if not exists whatsapp_consent_events_user_occurred_idx
  on public.whatsapp_consent_events (user_id, occurred_at desc);

alter table public.whatsapp_contacts enable row level security;
alter table public.whatsapp_consent_events enable row level security;

revoke all on public.whatsapp_contacts from public, anon, authenticated;
revoke all on public.whatsapp_consent_events from public, anon, authenticated;
grant select on public.whatsapp_contacts to authenticated;
grant select on public.whatsapp_consent_events to authenticated;

drop policy if exists "Users can read own WhatsApp contact" on public.whatsapp_contacts;
create policy "Users can read own WhatsApp contact"
  on public.whatsapp_contacts for select to authenticated
  using (auth.uid() = user_id);

drop policy if exists "Users can read own WhatsApp consent history" on public.whatsapp_consent_events;
create policy "Users can read own WhatsApp consent history"
  on public.whatsapp_consent_events for select to authenticated
  using (auth.uid() = user_id);

-- All writes go through this function so each grant/revocation is auditable.
create or replace function public.set_whatsapp_marketing_consent(
  p_phone_e164 text,
  p_enabled boolean,
  p_source text default 'profile',
  p_consent_version text default '2026-12-09-v1'
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, auth
as $function$
declare
  v_user_id uuid := auth.uid();
  v_phone text := nullif(trim(p_phone_e164), '');
  v_old_phone text;
  v_old_enabled boolean := false;
  v_source text := case when p_source in ('signup', 'profile') then p_source else 'profile' end;
  v_version text := coalesce(nullif(trim(p_consent_version), ''), '2026-12-09-v1');
begin
  if v_user_id is null then
    raise exception 'Autenticação necessária.' using errcode = '28000';
  end if;

  if v_phone is not null and v_phone !~ '^\+[1-9][0-9]{7,14}$' then
    raise exception 'Informe um telefone válido no formato internacional.' using errcode = '22023';
  end if;

  if p_enabled and v_phone is null then
    raise exception 'Informe um telefone válido para ativar o recebimento pelo WhatsApp.' using errcode = '22023';
  end if;

  select phone_e164, marketing_opt_in
    into v_old_phone, v_old_enabled
    from public.whatsapp_contacts
   where user_id = v_user_id
   for update;

  if not found and not p_enabled then
    return jsonb_build_object('success', true, 'marketing_opt_in', false);
  end if;

  if not found then
    insert into public.whatsapp_contacts (
      user_id, phone_e164, marketing_opt_in, consent_version, source, consented_at
    ) values (
      v_user_id, v_phone, true, v_version, v_source, now()
    );

    insert into public.whatsapp_consent_events (
      user_id, phone_e164, action, consent_version, source
    ) values (
      v_user_id, v_phone, 'granted', v_version, v_source
    );

    return jsonb_build_object('success', true, 'marketing_opt_in', true);
  end if;

  if p_enabled then
    if not v_old_enabled or v_old_phone is distinct from v_phone then
      update public.whatsapp_contacts
         set phone_e164 = v_phone,
             marketing_opt_in = true,
             consent_version = v_version,
             source = v_source,
             consented_at = now(),
             revoked_at = null,
             updated_at = now()
       where user_id = v_user_id;

      insert into public.whatsapp_consent_events (
        user_id, phone_e164, action, consent_version, source
      ) values (
        v_user_id, v_phone, 'granted', v_version, v_source
      );
    else
      update public.whatsapp_contacts
         set source = v_source, updated_at = now()
       where user_id = v_user_id;
    end if;
  else
    if v_old_enabled then
      update public.whatsapp_contacts
         set phone_e164 = coalesce(v_phone, v_old_phone),
             marketing_opt_in = false,
             source = v_source,
             revoked_at = now(),
             updated_at = now()
       where user_id = v_user_id;

      insert into public.whatsapp_consent_events (
        user_id, phone_e164, action, consent_version, source
      ) values (
        v_user_id, coalesce(v_phone, v_old_phone), 'revoked', v_version, v_source
      );
    elsif v_phone is not null and v_phone is distinct from v_old_phone then
      update public.whatsapp_contacts
         set phone_e164 = v_phone, source = v_source, updated_at = now()
       where user_id = v_user_id;
    end if;
  end if;

  return jsonb_build_object('success', true, 'marketing_opt_in', p_enabled);
end;
$function$;

revoke all on function public.set_whatsapp_marketing_consent(text, boolean, text, text)
  from public, anon;
grant execute on function public.set_whatsapp_marketing_consent(text, boolean, text, text)
  to authenticated;

-- Capture only an explicit opt-in supplied during signup. Invalid/missing phone data
-- fails closed: the account is created, but no WhatsApp permission is recorded.
create or replace function public.capture_whatsapp_signup_consent()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $function$
declare
  v_phone text := nullif(trim(new.raw_user_meta_data ->> 'phone_contact'), '');
  v_enabled boolean := coalesce(new.raw_user_meta_data ->> 'whatsapp_marketing_opt_in', 'false') = 'true';
  v_version text := coalesce(nullif(new.raw_user_meta_data ->> 'whatsapp_consent_version', ''), '2026-12-09-v1');
begin
  if not v_enabled or v_phone is null or v_phone !~ '^\+[1-9][0-9]{7,14}$' then
    return new;
  end if;

  insert into public.whatsapp_contacts (
    user_id, phone_e164, marketing_opt_in, consent_version, source, consented_at
  ) values (
    new.id, v_phone, true, v_version, 'signup', now()
  )
  on conflict (user_id) do nothing;

  if found then
    insert into public.whatsapp_consent_events (
      user_id, phone_e164, action, consent_version, source
    ) values (
      new.id, v_phone, 'granted', v_version, 'signup'
    );
  end if;

  return new;
exception when others then
  raise log 'WhatsApp signup consent capture failed for user %: %', new.id, sqlerrm;
  return new;
end;
$function$;

revoke all on function public.capture_whatsapp_signup_consent() from public, anon, authenticated;

drop trigger if exists on_auth_user_whatsapp_consent_created on auth.users;
create trigger on_auth_user_whatsapp_consent_created
  after insert on auth.users
  for each row execute function public.capture_whatsapp_signup_consent();

comment on table public.whatsapp_contacts is
  'Current WhatsApp marketing permission and destination per user. Only explicit opt-ins are eligible for marketing sends.';
comment on table public.whatsapp_consent_events is
  'Append-only audit trail of explicit WhatsApp marketing grants and revocations.';
