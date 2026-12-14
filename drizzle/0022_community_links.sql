CREATE TABLE "community_links" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"section" text NOT NULL,
	"kind" text NOT NULL,
	"label" text NOT NULL,
	"value" text,
	"url" text,
	"note" text,
	"position" smallint DEFAULT 0 NOT NULL,
	"updated_by" uuid,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "community_links_section" CHECK ("community_links"."section" in ('teamspeak', 'servidor', 'comunidade')),
	CONSTRAINT "community_links_kind" CHECK ("community_links"."kind" in ('copy', 'password', 'link', 'video')),
	CONSTRAINT "community_links_label_len" CHECK (char_length("community_links"."label") between 1 and 80),
	CONSTRAINT "community_links_value_len" CHECK (char_length(coalesce("community_links"."value", '')) <= 200),
	CONSTRAINT "community_links_url_len" CHECK (char_length(coalesce("community_links"."url", '')) <= 500),
	CONSTRAINT "community_links_note_len" CHECK (char_length(coalesce("community_links"."note", '')) <= 200),
	CONSTRAINT "community_links_has_content" CHECK ("community_links"."value" is not null or "community_links"."url" is not null)
);
--> statement-breakpoint
ALTER TABLE "community_links" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
-- Tem senha de sala e IP: nem a API do Supabase lê (nem logado). Só o servidor do site.
REVOKE ALL ON "community_links" FROM anon, authenticated;--> statement-breakpoint
ALTER TABLE "community_links" ADD CONSTRAINT "community_links_updated_by_players_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."players"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "community_links_section_idx" ON "community_links" USING btree ("section","position");--> statement-breakpoint
CREATE INDEX "community_links_updated_by_idx" ON "community_links" USING btree ("updated_by");--> statement-breakpoint
-- Links públicos da descrição do grupo (14/12/2026). Endereço do TS, senhas das
-- salas e IP do servidor NÃO entram aqui (repositório público): o admin
-- cadastra em /admin/comunidade.
INSERT INTO "community_links" ("section", "kind", "label", "url", "note", "position") VALUES
  ('teamspeak', 'video', 'Como entrar nos canais do TS', 'https://www.youtube.com/watch?v=bX1IkPJbJMM', 'Passo a passo em vídeo', 10),
  ('teamspeak', 'link', 'Baixar o TeamSpeak 3', 'https://www.teamspeak.com/en/downloads/?product=ts3#ts3client', 'Site oficial, versão cliente', 50),
  ('servidor', 'video', 'Como entrar no servidor', 'https://www.youtube.com/watch?v=TEFHQi8xzAc', 'Passo a passo em vídeo', 10),
  ('servidor', 'link', 'Site de skins', 'https://inventory.cstrike.app/', 'Escolha as skins que aparecem no servidor', 30),
  ('comunidade', 'link', 'Grupo da Resenha na Steam', 'https://steamcommunity.com/groups/resenhacs226', NULL, 10);
