-- Keep database enforcement aligned with the product's plan limits.
-- Plus is unlimited; Essencial and legacy Fundador are capped at 20; Free at 3.
CREATE OR REPLACE FUNCTION public.check_limite_sermoes()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $function$
DECLARE
  v_total integer;
  v_plano text;
  v_expira_em timestamptz;
  v_limite integer;
BEGIN
  PERFORM pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(NEW.user_id::text, 0)
  );

  IF EXISTS (
    SELECT 1 FROM public.sermoes s
    WHERE s.id = NEW.id AND s.user_id = NEW.user_id
  ) THEN
    RETURN NEW;
  END IF;

  SELECT p.plano, p.plano_expira_em
    INTO v_plano, v_expira_em
  FROM public.profiles p
  WHERE p.id = NEW.user_id;

  IF v_expira_em IS NOT NULL AND v_expira_em <= pg_catalog.now() THEN
    v_plano := 'gratuito';
  END IF;

  v_limite := CASE
    WHEN v_plano = 'plus' THEN NULL
    WHEN v_plano IN ('essencial', 'fundador') THEN 20
    ELSE 3
  END;

  IF v_limite IS NULL THEN
    RETURN NEW;
  END IF;

  SELECT pg_catalog.count(*) INTO v_total
  FROM public.sermoes s
  WHERE s.user_id = NEW.user_id;

  IF v_total >= v_limite THEN
    RAISE EXCEPTION 'Limite de % sermões do plano % atingido. Faça upgrade para continuar.',
      v_limite, COALESCE(v_plano, 'gratuito')
      USING ERRCODE = 'P0001';
  END IF;

  RETURN NEW;
END;
$function$;

-- The limit function is a trigger-only function, not a public RPC endpoint.
REVOKE ALL ON FUNCTION public.check_limite_sermoes() FROM PUBLIC, anon, authenticated;

-- Views must run with the caller's privileges so underlying RLS policies apply.
ALTER VIEW public.funnel_overview SET (security_invoker = true);
ALTER VIEW public.funnel_conversion SET (security_invoker = true);
ALTER VIEW public.retention_7d SET (security_invoker = true);
ALTER VIEW public.revenue_mrr SET (security_invoker = true);
ALTER VIEW public.user_activity SET (security_invoker = true);

REVOKE ALL PRIVILEGES ON public.funnel_overview, public.funnel_conversion,
  public.retention_7d, public.revenue_mrr, public.user_activity
FROM PUBLIC, anon;
GRANT SELECT ON public.funnel_overview, public.funnel_conversion,
  public.retention_7d, public.revenue_mrr, public.user_activity
TO authenticated;

-- Trigger/event-trigger functions must not be callable as REST RPCs.
REVOKE ALL ON FUNCTION public.aplicar_plano_pendente() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.enviar_novo_usuario_resend() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.handle_new_user() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.log_mudanca_plano() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.rls_auto_enable() FROM PUBLIC, anon, authenticated;

-- Administrative RPCs keep authenticated access because they enforce role='admin'
-- internally; anonymous callers are not allowed to invoke them.
REVOKE ALL ON FUNCTION public.admin_analytics_resumo() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.admin_metricas_sessao() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_analytics_resumo() TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_metricas_sessao() TO authenticated;

-- Pin search_path for the two trigger functions flagged by the database linter.
ALTER FUNCTION public.enviar_novo_usuario_resend() SET search_path = pg_catalog, public, net;
ALTER FUNCTION public.log_mudanca_plano() SET search_path = pg_catalog, public;
