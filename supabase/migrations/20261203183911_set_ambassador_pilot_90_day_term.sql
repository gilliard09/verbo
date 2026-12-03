alter table public.ambassadors alter column ends_at set default (now() + interval '90 days');
