-- Move a função auxiliar de RLS para um schema que a API REST não expõe.
-- As políticas continuam valendo (elas guardam a função pelo OID).
CREATE SCHEMA IF NOT EXISTS private;
--> statement-breakpoint
REVOKE ALL ON SCHEMA private FROM public, anon;
--> statement-breakpoint
GRANT USAGE ON SCHEMA private TO authenticated;
--> statement-breakpoint
ALTER FUNCTION public.is_active_member() SET SCHEMA private;
