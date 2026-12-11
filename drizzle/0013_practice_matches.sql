ALTER TABLE "lobbies" ADD COLUMN "practice" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "matches" ADD COLUMN "practice" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "lobbies" ADD CONSTRAINT "lobbies_practice_no_season" CHECK (not "lobbies"."practice" or "lobbies"."season_id" is null);--> statement-breakpoint
ALTER TABLE "matches" ADD CONSTRAINT "matches_practice_no_season" CHECK (not "matches"."practice" or "matches"."season_id" is null);