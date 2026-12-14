ALTER TABLE "players" ADD COLUMN "gc_id" text;--> statement-breakpoint
ALTER TABLE "players" ADD COLUMN "gc_level" smallint;--> statement-breakpoint
ALTER TABLE "players" ADD CONSTRAINT "players_gc_id_fmt" CHECK ("players"."gc_id" ~ '^[0-9]{1,12}$');--> statement-breakpoint
ALTER TABLE "players" ADD CONSTRAINT "players_gc_level_range" CHECK ("players"."gc_level" between 1 and 21);