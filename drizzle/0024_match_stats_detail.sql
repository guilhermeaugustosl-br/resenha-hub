-- Stats detalhadas por mapa que o MatchZy já manda (multi-kills, first kills,
-- KAST, clutches, dano de utilitária). Só colunas novas com padrão 0: não mexe
-- em nada que já existe.
ALTER TABLE "match_player_map_stats" ADD COLUMN "k1" smallint DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "match_player_map_stats" ADD COLUMN "k2" smallint DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "match_player_map_stats" ADD COLUMN "k3" smallint DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "match_player_map_stats" ADD COLUMN "k4" smallint DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "match_player_map_stats" ADD COLUMN "first_kills" smallint DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "match_player_map_stats" ADD COLUMN "first_deaths" smallint DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "match_player_map_stats" ADD COLUMN "kast_rounds" smallint DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "match_player_map_stats" ADD COLUMN "clutches_won" smallint DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "match_player_map_stats" ADD COLUMN "utility_damage" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "match_player_map_stats" ADD COLUMN "flash_assists" smallint DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "match_player_map_stats" ADD COLUMN "trade_kills" smallint DEFAULT 0 NOT NULL;
