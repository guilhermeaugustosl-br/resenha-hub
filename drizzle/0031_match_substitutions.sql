CREATE TABLE "match_substitutions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"match_id" uuid NOT NULL,
	"team" "team_side" NOT NULL,
	"out_player_id" uuid NOT NULL,
	"in_player_id" uuid,
	"requested_by" uuid,
	"requested_at" timestamp with time zone,
	"filled_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "match_substitutions_filled" CHECK (("match_substitutions"."filled_at" is null) = ("match_substitutions"."in_player_id" is null) and ("match_substitutions"."filled_at" is null or "match_substitutions"."requested_at" is not null))
);
--> statement-breakpoint
ALTER TABLE "match_substitutions" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "match_substitutions" ADD CONSTRAINT "match_substitutions_match_id_matches_id_fk" FOREIGN KEY ("match_id") REFERENCES "public"."matches"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "match_substitutions" ADD CONSTRAINT "match_substitutions_out_player_id_players_id_fk" FOREIGN KEY ("out_player_id") REFERENCES "public"."players"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "match_substitutions" ADD CONSTRAINT "match_substitutions_in_player_id_players_id_fk" FOREIGN KEY ("in_player_id") REFERENCES "public"."players"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "match_substitutions" ADD CONSTRAINT "match_substitutions_requested_by_players_id_fk" FOREIGN KEY ("requested_by") REFERENCES "public"."players"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "match_substitutions_out_unique" ON "match_substitutions" USING btree ("match_id","out_player_id");--> statement-breakpoint
CREATE INDEX "match_substitutions_in_idx" ON "match_substitutions" USING btree ("in_player_id");--> statement-breakpoint
CREATE INDEX "match_substitutions_out_idx" ON "match_substitutions" USING btree ("out_player_id");--> statement-breakpoint
CREATE INDEX "match_substitutions_requested_by_idx" ON "match_substitutions" USING btree ("requested_by");--> statement-breakpoint
CREATE POLICY "match_substitutions_read" ON "match_substitutions" AS PERMISSIVE FOR SELECT TO "authenticated" USING ((select private.is_active_member()));