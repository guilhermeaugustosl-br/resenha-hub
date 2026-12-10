CREATE TYPE "public"."cs_side" AS ENUM('CT', 'T');--> statement-breakpoint
CREATE TYPE "public"."lobby_status" AS ENUM('open', 'full', 'balancing', 'veto', 'live', 'finished', 'cancelled');--> statement-breakpoint
CREATE TYPE "public"."match_format" AS ENUM('bo1', 'bo3');--> statement-breakpoint
CREATE TYPE "public"."player_role" AS ENUM('admin', 'organizer', 'member');--> statement-breakpoint
CREATE TYPE "public"."player_status" AS ENUM('active', 'suspended', 'deleted');--> statement-breakpoint
CREATE TYPE "public"."team_side" AS ENUM('A', 'B');--> statement-breakpoint
CREATE TYPE "public"."veto_kind" AS ENUM('ban', 'pick', 'side');--> statement-breakpoint
CREATE TABLE "audit_log" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"actor_id" uuid,
	"action" text NOT NULL,
	"entity" text NOT NULL,
	"entity_id" text,
	"data" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "audit_log" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "game_servers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"host" text NOT NULL,
	"port" integer DEFAULT 27015 NOT NULL,
	"password_enc" text,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "game_servers_port_range" CHECK ("game_servers"."port" between 1 and 65535)
);
--> statement-breakpoint
ALTER TABLE "game_servers" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "invites" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"code_hash" text NOT NULL,
	"role" "player_role" DEFAULT 'member' NOT NULL,
	"created_by" uuid NOT NULL,
	"used_by" uuid,
	"used_at" timestamp with time zone,
	"expires_at" timestamp with time zone NOT NULL,
	"revoked_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "invites_code_hash_unique" UNIQUE("code_hash")
);
--> statement-breakpoint
ALTER TABLE "invites" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "lobbies" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"created_by" uuid NOT NULL,
	"season_id" uuid,
	"server_id" uuid,
	"status" "lobby_status" DEFAULT 'open' NOT NULL,
	"format" "match_format" DEFAULT 'bo1' NOT NULL,
	"max_players" smallint DEFAULT 10 NOT NULL,
	"scheduled_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "lobbies" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "lobby_players" (
	"lobby_id" uuid NOT NULL,
	"player_id" uuid NOT NULL,
	"joined_at" timestamp with time zone DEFAULT now() NOT NULL,
	"waitlist" boolean DEFAULT false NOT NULL,
	CONSTRAINT "lobby_players_lobby_id_player_id_pk" PRIMARY KEY("lobby_id","player_id")
);
--> statement-breakpoint
ALTER TABLE "lobby_players" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "maps" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"slug" text NOT NULL,
	"name" text NOT NULL,
	"image_url" text,
	"in_pool" boolean DEFAULT true NOT NULL,
	CONSTRAINT "maps_slug_unique" UNIQUE("slug")
);
--> statement-breakpoint
ALTER TABLE "maps" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "match_maps" (
	"match_id" uuid NOT NULL,
	"order" smallint NOT NULL,
	"map_id" uuid NOT NULL,
	"picked_by" "team_side",
	"team_a_start_side" "cs_side",
	"score_a" smallint,
	"score_b" smallint,
	CONSTRAINT "match_maps_match_id_order_pk" PRIMARY KEY("match_id","order")
);
--> statement-breakpoint
ALTER TABLE "match_maps" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "match_players" (
	"match_id" uuid NOT NULL,
	"player_id" uuid NOT NULL,
	"team" "team_side" NOT NULL,
	"mu_before" double precision NOT NULL,
	"sigma_before" double precision NOT NULL,
	"mu_after" double precision,
	"sigma_after" double precision,
	"kills" smallint,
	"deaths" smallint,
	"assists" smallint,
	"adr" numeric(5, 1),
	"hs_pct" numeric(4, 1),
	CONSTRAINT "match_players_match_id_player_id_pk" PRIMARY KEY("match_id","player_id"),
	CONSTRAINT "match_players_stats_nonneg" CHECK (coalesce("match_players"."kills",0) >= 0 and coalesce("match_players"."deaths",0) >= 0 and coalesce("match_players"."assists",0) >= 0)
);
--> statement-breakpoint
ALTER TABLE "match_players" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "matches" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"lobby_id" uuid NOT NULL,
	"season_id" uuid,
	"format" "match_format" NOT NULL,
	"captain_a" uuid,
	"captain_b" uuid,
	"veto_starts" "team_side",
	"winner" "team_side",
	"predicted_win_a" double precision,
	"started_at" timestamp with time zone,
	"finished_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "matches_lobby_id_unique" UNIQUE("lobby_id")
);
--> statement-breakpoint
ALTER TABLE "matches" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "players" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid,
	"nickname" text NOT NULL,
	"avatar_url" text,
	"role" "player_role" DEFAULT 'member' NOT NULL,
	"status" "player_status" DEFAULT 'active' NOT NULL,
	"steam_id64" text,
	"rating_mu" double precision DEFAULT 25 NOT NULL,
	"rating_sigma" double precision DEFAULT 8.333333333333334 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "players_user_id_unique" UNIQUE("user_id"),
	CONSTRAINT "players_steam_id64_unique" UNIQUE("steam_id64"),
	CONSTRAINT "players_nickname_len" CHECK (char_length("players"."nickname") between 2 and 24),
	CONSTRAINT "players_steam_id64_fmt" CHECK ("players"."steam_id64" ~ '^7656119[0-9]{10}$')
);
--> statement-breakpoint
ALTER TABLE "players" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "rating_history" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"player_id" uuid NOT NULL,
	"match_id" uuid NOT NULL,
	"season_id" uuid,
	"mu" double precision NOT NULL,
	"sigma" double precision NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "rating_history" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "seasons" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"starts_at" timestamp with time zone NOT NULL,
	"ends_at" timestamp with time zone,
	"is_active" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "seasons" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "veto_actions" (
	"match_id" uuid NOT NULL,
	"step" smallint NOT NULL,
	"team" "team_side" NOT NULL,
	"kind" "veto_kind" NOT NULL,
	"map_id" uuid NOT NULL,
	"side" "cs_side",
	"actor_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "veto_actions_match_id_step_pk" PRIMARY KEY("match_id","step")
);
--> statement-breakpoint
ALTER TABLE "veto_actions" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "audit_log" ADD CONSTRAINT "audit_log_actor_id_players_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."players"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invites" ADD CONSTRAINT "invites_created_by_players_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."players"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invites" ADD CONSTRAINT "invites_used_by_players_id_fk" FOREIGN KEY ("used_by") REFERENCES "public"."players"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lobbies" ADD CONSTRAINT "lobbies_created_by_players_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."players"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lobbies" ADD CONSTRAINT "lobbies_season_id_seasons_id_fk" FOREIGN KEY ("season_id") REFERENCES "public"."seasons"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lobbies" ADD CONSTRAINT "lobbies_server_id_game_servers_id_fk" FOREIGN KEY ("server_id") REFERENCES "public"."game_servers"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lobby_players" ADD CONSTRAINT "lobby_players_lobby_id_lobbies_id_fk" FOREIGN KEY ("lobby_id") REFERENCES "public"."lobbies"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lobby_players" ADD CONSTRAINT "lobby_players_player_id_players_id_fk" FOREIGN KEY ("player_id") REFERENCES "public"."players"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "match_maps" ADD CONSTRAINT "match_maps_match_id_matches_id_fk" FOREIGN KEY ("match_id") REFERENCES "public"."matches"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "match_maps" ADD CONSTRAINT "match_maps_map_id_maps_id_fk" FOREIGN KEY ("map_id") REFERENCES "public"."maps"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "match_players" ADD CONSTRAINT "match_players_match_id_matches_id_fk" FOREIGN KEY ("match_id") REFERENCES "public"."matches"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "match_players" ADD CONSTRAINT "match_players_player_id_players_id_fk" FOREIGN KEY ("player_id") REFERENCES "public"."players"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "matches" ADD CONSTRAINT "matches_lobby_id_lobbies_id_fk" FOREIGN KEY ("lobby_id") REFERENCES "public"."lobbies"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "matches" ADD CONSTRAINT "matches_season_id_seasons_id_fk" FOREIGN KEY ("season_id") REFERENCES "public"."seasons"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "matches" ADD CONSTRAINT "matches_captain_a_players_id_fk" FOREIGN KEY ("captain_a") REFERENCES "public"."players"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "matches" ADD CONSTRAINT "matches_captain_b_players_id_fk" FOREIGN KEY ("captain_b") REFERENCES "public"."players"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "players" ADD CONSTRAINT "players_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rating_history" ADD CONSTRAINT "rating_history_player_id_players_id_fk" FOREIGN KEY ("player_id") REFERENCES "public"."players"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rating_history" ADD CONSTRAINT "rating_history_match_id_matches_id_fk" FOREIGN KEY ("match_id") REFERENCES "public"."matches"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rating_history" ADD CONSTRAINT "rating_history_season_id_seasons_id_fk" FOREIGN KEY ("season_id") REFERENCES "public"."seasons"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "veto_actions" ADD CONSTRAINT "veto_actions_match_id_matches_id_fk" FOREIGN KEY ("match_id") REFERENCES "public"."matches"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "veto_actions" ADD CONSTRAINT "veto_actions_map_id_maps_id_fk" FOREIGN KEY ("map_id") REFERENCES "public"."maps"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "veto_actions" ADD CONSTRAINT "veto_actions_actor_id_players_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."players"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "audit_log_entity_idx" ON "audit_log" USING btree ("entity","entity_id");--> statement-breakpoint
CREATE INDEX "lobbies_status_idx" ON "lobbies" USING btree ("status");--> statement-breakpoint
CREATE INDEX "match_players_player_idx" ON "match_players" USING btree ("player_id");--> statement-breakpoint
CREATE INDEX "matches_season_idx" ON "matches" USING btree ("season_id");--> statement-breakpoint
CREATE UNIQUE INDEX "players_nickname_lower_idx" ON "players" USING btree (lower("nickname"));--> statement-breakpoint
CREATE INDEX "rating_history_player_idx" ON "rating_history" USING btree ("player_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "seasons_one_active_idx" ON "seasons" USING btree ("is_active") WHERE "seasons"."is_active";--> statement-breakpoint
CREATE UNIQUE INDEX "veto_actions_map_once_idx" ON "veto_actions" USING btree ("match_id","map_id") WHERE "veto_actions"."kind" in ('ban', 'pick');--> statement-breakpoint
CREATE POLICY "lobbies_read" ON "lobbies" AS PERMISSIVE FOR SELECT TO "authenticated" USING ((select public.is_active_member()));--> statement-breakpoint
CREATE POLICY "lobby_players_read" ON "lobby_players" AS PERMISSIVE FOR SELECT TO "authenticated" USING ((select public.is_active_member()));--> statement-breakpoint
CREATE POLICY "maps_read" ON "maps" AS PERMISSIVE FOR SELECT TO "authenticated" USING ((select public.is_active_member()));--> statement-breakpoint
CREATE POLICY "match_maps_read" ON "match_maps" AS PERMISSIVE FOR SELECT TO "authenticated" USING ((select public.is_active_member()));--> statement-breakpoint
CREATE POLICY "match_players_read" ON "match_players" AS PERMISSIVE FOR SELECT TO "authenticated" USING ((select public.is_active_member()));--> statement-breakpoint
CREATE POLICY "matches_read" ON "matches" AS PERMISSIVE FOR SELECT TO "authenticated" USING ((select public.is_active_member()));--> statement-breakpoint
CREATE POLICY "players_read" ON "players" AS PERMISSIVE FOR SELECT TO "authenticated" USING ((select public.is_active_member()));--> statement-breakpoint
CREATE POLICY "rating_history_read" ON "rating_history" AS PERMISSIVE FOR SELECT TO "authenticated" USING ((select public.is_active_member()));--> statement-breakpoint
CREATE POLICY "seasons_read" ON "seasons" AS PERMISSIVE FOR SELECT TO "authenticated" USING ((select public.is_active_member()));--> statement-breakpoint
CREATE POLICY "veto_actions_read" ON "veto_actions" AS PERMISSIVE FOR SELECT TO "authenticated" USING ((select public.is_active_member()));