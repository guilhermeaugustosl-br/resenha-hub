-- Gui pediu (14/12/2026) para voltar Overpass e Vertigo ao pool e incluir Cobblestone.
-- Pool fica com 10 mapas; o veto passa a ter bans até sobrar 1 (ver src/lib/veto.ts).
-- Cobblestone voltou oficialmente ao CS2 em 17/11/2026 com o nome de arquivo de_cbble.
INSERT INTO "maps" ("slug", "name", "in_pool") VALUES ('de_cbble', 'Cobblestone', true)
ON CONFLICT ("slug") DO UPDATE SET "in_pool" = true, "name" = 'Cobblestone';
--> statement-breakpoint
UPDATE "maps" SET "in_pool" = true WHERE "slug" IN ('de_overpass', 'de_vertigo');
