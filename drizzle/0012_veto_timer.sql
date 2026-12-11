ALTER TABLE "matches" ADD COLUMN "veto_turn_seconds" smallint DEFAULT 30 NOT NULL;--> statement-breakpoint
ALTER TABLE "matches" ADD COLUMN "veto_turn_started_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "matches" ADD CONSTRAINT "matches_veto_turn_seconds" CHECK ("matches"."veto_turn_seconds" = 0 or "matches"."veto_turn_seconds" between 10 and 300);