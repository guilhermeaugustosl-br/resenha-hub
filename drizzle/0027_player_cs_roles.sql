CREATE TYPE "public"."cs_role" AS ENUM('awper', 'entry', 'support', 'lurker', 'igl', 'rifler', 'anchor');--> statement-breakpoint
ALTER TABLE "players" ADD COLUMN "cs_role_main" "cs_role";--> statement-breakpoint
ALTER TABLE "players" ADD COLUMN "cs_role_alt" "cs_role";--> statement-breakpoint
ALTER TABLE "players" ADD CONSTRAINT "players_cs_roles" CHECK ("players"."cs_role_alt" is null or ("players"."cs_role_main" is not null and "players"."cs_role_alt" <> "players"."cs_role_main"));