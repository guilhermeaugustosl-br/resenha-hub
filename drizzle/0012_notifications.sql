-- Id do jogador logado (ativo), para a política "cada um lê só os próprios avisos".
-- SECURITY DEFINER para consultar players sem esbarrar no RLS; fica no schema
-- private, que a API REST não expõe.
CREATE OR REPLACE FUNCTION private.current_player_id()
RETURNS uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT p.id FROM public.players p
  WHERE p.user_id = auth.uid() AND p.status = 'active'
  LIMIT 1
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION private.current_player_id() FROM public, anon;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION private.current_player_id() TO authenticated;
--> statement-breakpoint
CREATE TYPE "public"."notification_kind" AS ENUM('lobby_open', 'lobby_cancelled', 'lobby_kicked', 'waitlist_promoted', 'checkin_started', 'teams_ready', 'match_released', 'match_finished', 'achievement', 'penalty', 'penalty_revoked');--> statement-breakpoint
CREATE TABLE "notifications" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"player_id" uuid NOT NULL,
	"kind" "notification_kind" NOT NULL,
	"title" text NOT NULL,
	"body" text,
	"href" text,
	"read_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "notifications_title_len" CHECK (char_length("notifications"."title") <= 120),
	CONSTRAINT "notifications_body_len" CHECK (char_length(coalesce("notifications"."body", '')) <= 300),
	CONSTRAINT "notifications_href_internal" CHECK ("notifications"."href" is null or "notifications"."href" ~ '^/[^/]')
);
--> statement-breakpoint
ALTER TABLE "notifications" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_player_id_players_id_fk" FOREIGN KEY ("player_id") REFERENCES "public"."players"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "notifications_player_idx" ON "notifications" USING btree ("player_id","created_at");--> statement-breakpoint
CREATE POLICY "notifications_read_own" ON "notifications" AS PERMISSIVE FOR SELECT TO "authenticated" USING ("notifications"."player_id" = (select private.current_player_id()));
--> statement-breakpoint
-- Aviso novo chega na hora no sininho. O Realtime respeita a política acima:
-- cada pessoa só recebe os próprios avisos.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime')
     AND NOT EXISTS (
       SELECT 1 FROM pg_publication_tables
       WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'notifications'
     ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE "notifications";
  END IF;
END
$$;
