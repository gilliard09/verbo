revoke all on function public.get_ambassador_metrics(uuid) from public, anon;
grant execute on function public.get_ambassador_metrics(uuid) to authenticated;
revoke all on function public.link_ambassador_by_email() from public, anon, authenticated;
