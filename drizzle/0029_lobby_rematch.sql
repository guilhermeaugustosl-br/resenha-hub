ALTER TABLE "lobbies" ADD COLUMN "rematch_of" uuid;--> statement-breakpoint
ALTER TABLE "lobbies" ADD CONSTRAINT "lobbies_rematch_of_lobbies_id_fk" FOREIGN KEY ("rematch_of") REFERENCES "public"."lobbies"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "lobbies_rematch_of_idx" ON "lobbies" USING btree ("rematch_of");