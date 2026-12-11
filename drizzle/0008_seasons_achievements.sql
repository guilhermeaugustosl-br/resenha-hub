CREATE TABLE "season_standings" (
	"season_id" uuid NOT NULL,
	"player_id" uuid NOT NULL,
	"position" smallint,
	"rating" double precision NOT NULL,
	"played" smallint NOT NULL,
	"wins" smallint NOT NULL,
	CONSTRAINT "season_standings_season_id_player_id_pk" PRIMARY KEY("season_id","player_id")
);
--> statement-breakpoint
ALTER TABLE "season_standings" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "match_player_map_stats" ADD COLUMN "aces" smallint DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "seasons" ADD COLUMN "champion_id" uuid;--> statement-breakpoint
ALTER TABLE "season_standings" ADD CONSTRAINT "season_standings_season_id_seasons_id_fk" FOREIGN KEY ("season_id") REFERENCES "public"."seasons"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "season_standings" ADD CONSTRAINT "season_standings_player_id_players_id_fk" FOREIGN KEY ("player_id") REFERENCES "public"."players"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "season_standings_player_idx" ON "season_standings" USING btree ("player_id");--> statement-breakpoint
ALTER TABLE "seasons" ADD CONSTRAINT "seasons_champion_id_players_id_fk" FOREIGN KEY ("champion_id") REFERENCES "public"."players"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE POLICY "season_standings_read" ON "season_standings" AS PERMISSIVE FOR SELECT TO "authenticated" USING ((select private.is_active_member()));