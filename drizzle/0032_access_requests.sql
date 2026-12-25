ALTER TYPE "public"."notification_kind" ADD VALUE 'access_request';--> statement-breakpoint
CREATE TABLE "access_requests" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"nickname" text NOT NULL,
	"email" text NOT NULL,
	"message" text,
	"status" text DEFAULT 'pending' NOT NULL,
	"decided_by" uuid,
	"decided_at" timestamp with time zone,
	"invite_id" uuid,
	"emailed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "access_requests_status" CHECK ("access_requests"."status" in ('pending', 'approved', 'rejected')),
	CONSTRAINT "access_requests_decided" CHECK (("access_requests"."status" = 'pending') = ("access_requests"."decided_at" is null)),
	CONSTRAINT "access_requests_nickname_len" CHECK (char_length("access_requests"."nickname") between 2 and 24),
	CONSTRAINT "access_requests_email_len" CHECK (char_length("access_requests"."email") <= 254),
	CONSTRAINT "access_requests_message_len" CHECK (char_length(coalesce("access_requests"."message", '')) <= 200)
);
--> statement-breakpoint
ALTER TABLE "access_requests" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "access_requests" ADD CONSTRAINT "access_requests_decided_by_players_id_fk" FOREIGN KEY ("decided_by") REFERENCES "public"."players"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "access_requests" ADD CONSTRAINT "access_requests_invite_id_invites_id_fk" FOREIGN KEY ("invite_id") REFERENCES "public"."invites"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "access_requests_pending_email_idx" ON "access_requests" USING btree ("email") WHERE "access_requests"."status" = 'pending';--> statement-breakpoint
CREATE INDEX "access_requests_status_idx" ON "access_requests" USING btree ("status","created_at");--> statement-breakpoint
CREATE INDEX "access_requests_invite_idx" ON "access_requests" USING btree ("invite_id");--> statement-breakpoint
CREATE INDEX "access_requests_decided_by_idx" ON "access_requests" USING btree ("decided_by");
--> statement-breakpoint
-- Só o servidor lê e escreve (RLS sem política já bloqueia; isto tira também a permissão).
REVOKE ALL ON TABLE "access_requests" FROM anon, authenticated;
