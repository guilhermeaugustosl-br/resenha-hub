CREATE TABLE "matchzy_events" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"server_match_id" bigint NOT NULL,
	"event" text NOT NULL,
	"map_number" smallint,
	"round_number" smallint,
	"body_hash" text NOT NULL,
	"payload" jsonb,
	"result" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "matchzy_events_body_hash_unique" UNIQUE("body_hash"),
	CONSTRAINT "matchzy_events_event_len" CHECK (char_length("matchzy_events"."event") <= 40),
	CONSTRAINT "matchzy_events_result_len" CHECK (char_length(coalesce("matchzy_events"."result", '')) <= 300)
);
--> statement-breakpoint
ALTER TABLE "matchzy_events" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "matches" ADD COLUMN "live_map" smallint;--> statement-breakpoint
ALTER TABLE "matches" ADD COLUMN "live_round" smallint;--> statement-breakpoint
ALTER TABLE "matches" ADD COLUMN "live_score_a" smallint;--> statement-breakpoint
ALTER TABLE "matches" ADD COLUMN "live_score_b" smallint;--> statement-breakpoint
ALTER TABLE "matches" ADD COLUMN "server_event_at" timestamp with time zone;--> statement-breakpoint
CREATE INDEX "matchzy_events_match_idx" ON "matchzy_events" USING btree ("server_match_id","created_at");