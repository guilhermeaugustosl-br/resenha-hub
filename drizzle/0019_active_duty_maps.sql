-- Pool de mapas = Active Duty pedido pelo Gui (14/12/2026):
-- Ancient, Anubis, Cache, Dust II, Inferno, Mirage e Nuke.
-- Mapas que saem (Overpass, Train, Vertigo) continuam cadastrados com in_pool = false,
-- para o histórico de partidas, vetos e o Raio-X dos mapas antigos não quebrarem.
INSERT INTO "maps" ("slug", "name", "in_pool") VALUES ('de_cache', 'Cache', true)
ON CONFLICT ("slug") DO NOTHING;
--> statement-breakpoint
UPDATE "maps" SET "name" = 'Dust II' WHERE "slug" = 'de_dust2';
--> statement-breakpoint
UPDATE "maps" SET "in_pool" = ("slug" IN (
  'de_ancient', 'de_anubis', 'de_cache', 'de_dust2', 'de_inferno', 'de_mirage', 'de_nuke'
));
