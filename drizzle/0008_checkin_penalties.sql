CREATE TYPE "public"."penalty_kind" AS ENUM('warning', 'suspension');--> statement-breakpoint
CREATE TYPE "public"."penalty_reason" AS ENUM('no_show', 'abandon', 'behavior', 'other');--> statement-breakpoint
CREATE TABLE "community_settings" (
	"id" smallint PRIMARY KEY DEFAULT 1 NOT NULL,
	"checkin_window_minutes" smallint DEFAULT 5 NOT NULL,
	"checkin_lead_minutes" smallint DEFAULT 15 NOT NULL,
	"strike_window_days" smallint DEFAULT 30 NOT NULL,
	"ladder_hours" integer[] DEFAULT '{0,24,72,168}'::integer[] NOT NULL,
	"updated_by" uuid,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "community_settings_singleton" CHECK ("community_settings"."id" = 1),
	CONSTRAINT "community_settings_checkin_window" CHECK ("community_settings"."checkin_window_minutes" between 1 and 60),
	CONSTRAINT "community_settings_checkin_lead" CHECK ("community_settings"."checkin_lead_minutes" between 0 and 240),
	CONSTRAINT "community_settings_strike_window" CHECK ("community_settings"."strike_window_days" between 1 and 365)
);
--> statement-breakpoint
ALTER TABLE "community_settings" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "penalties" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"player_id" uuid NOT NULL,
	"kind" "penalty_kind" NOT NULL,
	"reason" "penalty_reason" NOT NULL,
	"lobby_id" uuid,
	"note" text,
	"starts_at" timestamp with time zone DEFAULT now() NOT NULL,
	"ends_at" timestamp with time zone,
	"created_by" uuid,
	"revoked_at" timestamp with time zone,
	"revoked_by" uuid,
	"revoke_note" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "penalties_note_len" CHECK (char_length(coalesce("penalties"."note", '')) <= 300),
	CONSTRAINT "penalties_revoke_note_len" CHECK (char_length(coalesce("penalties"."revoke_note", '')) <= 300),
	CONSTRAINT "penalties_kind_ends" CHECK (("penalties"."kind" = 'warning' and "penalties"."ends_at" is null) or ("penalties"."kind" = 'suspension' and "penalties"."ends_at" > "penalties"."starts_at"))
);
--> statement-breakpoint
ALTER TABLE "penalties" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "lobby_players" ADD COLUMN "checkin_due_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "lobby_players" ADD COLUMN "checked_in_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "community_settings" ADD CONSTRAINT "community_settings_updated_by_players_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."players"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "penalties" ADD CONSTRAINT "penalties_player_id_players_id_fk" FOREIGN KEY ("player_id") REFERENCES "public"."players"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "penalties" ADD CONSTRAINT "penalties_lobby_id_lobbies_id_fk" FOREIGN KEY ("lobby_id") REFERENCES "public"."lobbies"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "penalties" ADD CONSTRAINT "penalties_created_by_players_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."players"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "penalties" ADD CONSTRAINT "penalties_revoked_by_players_id_fk" FOREIGN KEY ("revoked_by") REFERENCES "public"."players"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "penalties_player_idx" ON "penalties" USING btree ("player_id","created_at");--> statement-breakpoint
CREATE POLICY "community_settings_read" ON "community_settings" AS PERMISSIVE FOR SELECT TO "authenticated" USING ((select private.is_active_member()));--> statement-breakpoint
INSERT INTO "community_settings" ("id") VALUES (1) ON CONFLICT DO NOTHING;