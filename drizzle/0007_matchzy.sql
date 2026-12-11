CREATE TABLE "match_player_map_stats" (
	"match_id" uuid NOT NULL,
	"map_order" smallint NOT NULL,
	"player_id" uuid NOT NULL,
	"kills" smallint DEFAULT 0 NOT NULL,
	"deaths" smallint DEFAULT 0 NOT NULL,
	"assists" smallint DEFAULT 0 NOT NULL,
	"damage" integer DEFAULT 0 NOT NULL,
	"headshot_kills" smallint DEFAULT 0 NOT NULL,
	"rounds_played" smallint DEFAULT 0 NOT NULL,
	"mvps" smallint DEFAULT 0 NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "match_player_map_stats_match_id_map_order_player_id_pk" PRIMARY KEY("match_id","map_order","player_id")
);
--> statement-breakpoint
ALTER TABLE "match_player_map_stats" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "game_servers" ADD COLUMN "rcon_password_enc" text;--> statement-breakpoint
ALTER TABLE "matches" ADD COLUMN "server_match_id" bigserial NOT NULL;--> statement-breakpoint
ALTER TABLE "matches" ADD COLUMN "server_loaded_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "match_player_map_stats" ADD CONSTRAINT "match_player_map_stats_match_id_matches_id_fk" FOREIGN KEY ("match_id") REFERENCES "public"."matches"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "match_player_map_stats" ADD CONSTRAINT "match_player_map_stats_player_id_players_id_fk" FOREIGN KEY ("player_id") REFERENCES "public"."players"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "matches" ADD CONSTRAINT "matches_server_match_id_unique" UNIQUE("server_match_id");--> statement-breakpoint
CREATE POLICY "match_player_map_stats_read" ON "match_player_map_stats" AS PERMISSIVE FOR SELECT TO "authenticated" USING ((select private.is_active_member()));