ALTER TYPE "public"."notification_kind" ADD VALUE 'agenda_full';--> statement-breakpoint
CREATE TABLE "availability_votes" (
	"day" date NOT NULL,
	"hour" smallint NOT NULL,
	"player_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "availability_votes_day_hour_player_id_pk" PRIMARY KEY("day","hour","player_id"),
	CONSTRAINT "availability_votes_hour" CHECK ("availability_votes"."hour" between 0 and 23)
);
--> statement-breakpoint
ALTER TABLE "availability_votes" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "availability_votes" ADD CONSTRAINT "availability_votes_player_id_players_id_fk" FOREIGN KEY ("player_id") REFERENCES "public"."players"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "availability_votes_player_idx" ON "availability_votes" USING btree ("player_id");--> statement-breakpoint
CREATE POLICY "availability_votes_read" ON "availability_votes" AS PERMISSIVE FOR SELECT TO "authenticated" USING ((select private.is_active_member()));--> statement-breakpoint
-- A página da agenda atualiza na hora quando alguém marca ou desmarca.
-- O Realtime respeita a política acima (só membros ativos).
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime')
     AND NOT EXISTS (
       SELECT 1 FROM pg_publication_tables
       WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'availability_votes'
     ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE "availability_votes";
  END IF;
END
$$;
