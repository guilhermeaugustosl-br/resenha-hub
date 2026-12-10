-- Função usada pelas políticas de RLS: o usuário logado tem um perfil de
-- jogador ativo? Contas criadas sem convite (sem linha em players) não leem nada.
-- plpgsql para não exigir que a tabela players já exista ao criar a função.
-- SECURITY DEFINER evita recursão de RLS ao consultar players.
CREATE OR REPLACE FUNCTION public.is_active_member()
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  RETURN EXISTS (
    SELECT 1 FROM public.players p
    WHERE p.user_id = auth.uid() AND p.status = 'active'
  );
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.is_active_member() FROM public, anon;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.is_active_member() TO authenticated;
