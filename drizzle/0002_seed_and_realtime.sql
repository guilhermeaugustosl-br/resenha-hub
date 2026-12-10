-- Pool de mapas inicial (Active Duty de referência; confirmar antes do lançamento).
-- in_pool = false deixa o mapa cadastrado, mas fora do veto.
INSERT INTO "maps" ("slug", "name", "in_pool") VALUES
  ('de_mirage',   'Mirage',   true),
  ('de_overpass', 'Overpass', true),
  ('de_dust2',    'Dust2',    true),
  ('de_nuke',     'Nuke',     true),
  ('de_inferno',  'Inferno',  true),
  ('de_train',    'Train',    true),
  ('de_ancient',  'Ancient',  true),
  ('de_anubis',   'Anubis',   false),
  ('de_vertigo',  'Vertigo',  false)
ON CONFLICT ("slug") DO NOTHING;
--> statement-breakpoint
-- Tabelas transmitidas ao vivo pelo Supabase Realtime (lobby e veto).
-- O Realtime respeita as políticas de RLS de leitura.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE "lobbies", "lobby_players", "matches", "veto_actions";
  END IF;
END
$$;
