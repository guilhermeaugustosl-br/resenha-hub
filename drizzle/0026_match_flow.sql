CREATE TABLE "match_draft_choices" (
	"match_id" uuid NOT NULL,
	"round" smallint NOT NULL,
	"team" "team_side" NOT NULL,
	"player_id" uuid,
	"number" smallint NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "match_draft_choices_match_id_round_team_pk" PRIMARY KEY("match_id","round","team"),
	CONSTRAINT "match_draft_choices_number" CHECK ("match_draft_choices"."number" between 1 and 5)
);
--> statement-breakpoint
ALTER TABLE "match_draft_choices" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "match_draft_picks" (
	"match_id" uuid NOT NULL,
	"pick_no" smallint NOT NULL,
	"team" "team_side" NOT NULL,
	"player_id" uuid NOT NULL,
	"picked_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "match_draft_picks_match_id_pick_no_pk" PRIMARY KEY("match_id","pick_no")
);
--> statement-breakpoint
ALTER TABLE "match_draft_picks" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "match_drafts" (
	"match_id" uuid PRIMARY KEY NOT NULL,
	"phase" text DEFAULT 'parity' NOT NULL,
	"round" smallint DEFAULT 1 NOT NULL,
	"even_team" "team_side" NOT NULL,
	"chosen_a" boolean DEFAULT false NOT NULL,
	"chosen_b" boolean DEFAULT false NOT NULL,
	"number_a" smallint,
	"number_b" smallint,
	"first_pick" "team_side",
	"revealed_at" timestamp with time zone,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "match_drafts_phase" CHECK (phase in ('parity', 'picking', 'done')),
	CONSTRAINT "match_drafts_numbers" CHECK (coalesce(number_a, 1) between 1 and 5 and coalesce(number_b, 1) between 1 and 5)
);
--> statement-breakpoint
ALTER TABLE "match_drafts" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "match_events" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"match_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"player_id" uuid,
	"detail" text,
	"dedupe_key" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "match_events_kind_len" CHECK (char_length("match_events"."kind") <= 40),
	CONSTRAINT "match_events_detail_len" CHECK (char_length(coalesce("match_events"."detail", '')) <= 200)
);
--> statement-breakpoint
ALTER TABLE "match_events" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "matches" ADD COLUMN "released_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "matches" ADD COLUMN "released_by" uuid;--> statement-breakpoint
ALTER TABLE "matches" ADD COLUMN "team_mode" text DEFAULT 'balanced' NOT NULL;--> statement-breakpoint
ALTER TABLE "matches" ADD COLUMN "server_state" jsonb;--> statement-breakpoint
ALTER TABLE "matches" ADD COLUMN "server_polled_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "match_draft_choices" ADD CONSTRAINT "match_draft_choices_match_id_matches_id_fk" FOREIGN KEY ("match_id") REFERENCES "public"."matches"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "match_draft_choices" ADD CONSTRAINT "match_draft_choices_player_id_players_id_fk" FOREIGN KEY ("player_id") REFERENCES "public"."players"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "match_draft_picks" ADD CONSTRAINT "match_draft_picks_match_id_matches_id_fk" FOREIGN KEY ("match_id") REFERENCES "public"."matches"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "match_draft_picks" ADD CONSTRAINT "match_draft_picks_player_id_players_id_fk" FOREIGN KEY ("player_id") REFERENCES "public"."players"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "match_draft_picks" ADD CONSTRAINT "match_draft_picks_picked_by_players_id_fk" FOREIGN KEY ("picked_by") REFERENCES "public"."players"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "match_drafts" ADD CONSTRAINT "match_drafts_match_id_matches_id_fk" FOREIGN KEY ("match_id") REFERENCES "public"."matches"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "match_events" ADD CONSTRAINT "match_events_match_id_matches_id_fk" FOREIGN KEY ("match_id") REFERENCES "public"."matches"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "match_events" ADD CONSTRAINT "match_events_player_id_players_id_fk" FOREIGN KEY ("player_id") REFERENCES "public"."players"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "match_draft_choices_player_idx" ON "match_draft_choices" USING btree ("player_id");--> statement-breakpoint
CREATE UNIQUE INDEX "match_draft_picks_player" ON "match_draft_picks" USING btree ("match_id","player_id");--> statement-breakpoint
CREATE INDEX "match_draft_picks_player_idx" ON "match_draft_picks" USING btree ("player_id");--> statement-breakpoint
CREATE INDEX "match_draft_picks_picked_by_idx" ON "match_draft_picks" USING btree ("picked_by");--> statement-breakpoint
CREATE UNIQUE INDEX "match_events_dedupe" ON "match_events" USING btree ("match_id","dedupe_key");--> statement-breakpoint
CREATE INDEX "match_events_match_idx" ON "match_events" USING btree ("match_id","created_at");--> statement-breakpoint
CREATE INDEX "match_events_player_idx" ON "match_events" USING btree ("player_id");--> statement-breakpoint
ALTER TABLE "matches" ADD CONSTRAINT "matches_released_by_players_id_fk" FOREIGN KEY ("released_by") REFERENCES "public"."players"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "matches_released_by_idx" ON "matches" USING btree ("released_by");--> statement-breakpoint
ALTER TABLE "matches" ADD CONSTRAINT "matches_team_mode" CHECK ("matches"."team_mode" in ('balanced', 'draft'));--> statement-breakpoint
CREATE POLICY "match_draft_picks_read" ON "match_draft_picks" AS PERMISSIVE FOR SELECT TO "authenticated" USING ((select private.is_active_member()));--> statement-breakpoint
CREATE POLICY "match_drafts_read" ON "match_drafts" AS PERMISSIVE FOR SELECT TO "authenticated" USING ((select private.is_active_member()));--> statement-breakpoint
CREATE POLICY "match_events_read" ON "match_events" AS PERMISSIVE FOR SELECT TO "authenticated" USING ((select private.is_active_member()));--> statement-breakpoint
-- Partidas que já foram ao servidor antes desta versão contam como liberadas.
UPDATE "matches" SET "released_at" = "server_loaded_at" WHERE "server_loaded_at" IS NOT NULL AND "released_at" IS NULL;--> statement-breakpoint
-- Tempo real: draft, escolhas e linha do tempo da partida.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE "match_drafts", "match_draft_picks", "match_events";
  END IF;
END $$;
