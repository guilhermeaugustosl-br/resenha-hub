CREATE TABLE "teamspeak_links" (
	"player_id" uuid PRIMARY KEY NOT NULL,
	"uid" text,
	"nickname" text,
	"linked_at" timestamp with time zone,
	"pending_uid" text,
	"code_hash" text,
	"code_sent_at" timestamp with time zone,
	"attempts" smallint DEFAULT 0 NOT NULL,
	CONSTRAINT "teamspeak_links_uid_unique" UNIQUE("uid")
);
--> statement-breakpoint
ALTER TABLE "teamspeak_links" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "matches" ADD COLUMN "ts_state" jsonb;--> statement-breakpoint
ALTER TABLE "teamspeak_links" ADD CONSTRAINT "teamspeak_links_player_id_players_id_fk" FOREIGN KEY ("player_id") REFERENCES "public"."players"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
-- Só o servidor lê e escreve (RLS sem política já bloqueia; isto tira também a permissão).
REVOKE ALL ON TABLE "teamspeak_links" FROM anon, authenticated;
