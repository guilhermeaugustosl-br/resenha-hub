CREATE TABLE "match_demos" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"server_match_id" bigint NOT NULL,
	"map_number" smallint NOT NULL,
	"object_key" text NOT NULL,
	"size_bytes" bigint NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "match_demos_key_len" CHECK (char_length("match_demos"."object_key") <= 200)
);
--> statement-breakpoint
ALTER TABLE "match_demos" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE UNIQUE INDEX "match_demos_map_unique" ON "match_demos" USING btree ("server_match_id","map_number");