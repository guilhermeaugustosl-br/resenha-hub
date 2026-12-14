-- RH-BL-8/9: auditoria das ações de admin.
-- 1) O autor do registro não some se o jogador for excluído: guarda o apelido.
ALTER TABLE "audit_log" ADD COLUMN IF NOT EXISTS "actor_name" text;
--> statement-breakpoint
UPDATE "audit_log" a SET "actor_name" = p."nickname"
FROM "players" p
WHERE a."actor_id" = p."id" AND a."actor_name" IS NULL;
--> statement-breakpoint
-- 2) Mesmo FK que já está em produção (ON DELETE SET NULL), agora também no repositório.
ALTER TABLE "audit_log" DROP CONSTRAINT IF EXISTS "audit_log_actor_id_players_id_fk";
--> statement-breakpoint
ALTER TABLE "audit_log" ADD CONSTRAINT "audit_log_actor_id_players_id_fk"
  FOREIGN KEY ("actor_id") REFERENCES "public"."players"("id") ON DELETE SET NULL ON UPDATE NO ACTION;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "audit_log_created_idx" ON "audit_log" USING btree ("created_at");
--> statement-breakpoint
-- Preenche actor_name em todo registro novo, venha de onde vier.
CREATE OR REPLACE FUNCTION private.audit_log_fill_actor_name() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF NEW.actor_name IS NULL AND NEW.actor_id IS NOT NULL THEN
    SELECT p.nickname INTO NEW.actor_name FROM public.players p WHERE p.id = NEW.actor_id;
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
DROP TRIGGER IF EXISTS "audit_log_fill_actor_name" ON "audit_log";
--> statement-breakpoint
CREATE TRIGGER "audit_log_fill_actor_name" BEFORE INSERT ON "audit_log"
FOR EACH ROW EXECUTE FUNCTION private.audit_log_fill_actor_name();
--> statement-breakpoint
-- 3) Toda mudança de papel vira registro, inclusive as feitas direto no banco
-- (SQL Editor, Table Editor). O site informa quem fez com
-- set_config('resenha.actor_id', ..., true) na mesma transação; sem isso o
-- registro sai com actor_id nulo e "direct": true.
CREATE OR REPLACE FUNCTION private.audit_player_role() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
  actor_text text := nullif(current_setting('resenha.actor_id', true), '');
  actor uuid;
  extra jsonb := '{}'::jsonb;
BEGIN
  IF actor_text ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
    actor := actor_text::uuid;
  ELSE
    extra := jsonb_build_object('direct', true, 'dbUser', current_user::text);
  END IF;
  INSERT INTO public.audit_log (actor_id, action, entity, entity_id, data)
  VALUES (
    actor,
    'player.role_set',
    'players',
    NEW.id::text,
    jsonb_build_object(
      'from', CASE WHEN TG_OP = 'INSERT' THEN NULL ELSE OLD.role::text END,
      'to', NEW.role::text,
      'nickname', NEW.nickname
    ) || extra
  );
  RETURN NEW;
END $$;
--> statement-breakpoint
DROP TRIGGER IF EXISTS "players_role_audit_update" ON "players";
--> statement-breakpoint
CREATE TRIGGER "players_role_audit_update" AFTER UPDATE OF "role" ON "players"
FOR EACH ROW WHEN (OLD."role" IS DISTINCT FROM NEW."role")
EXECUTE FUNCTION private.audit_player_role();
--> statement-breakpoint
DROP TRIGGER IF EXISTS "players_role_audit_insert" ON "players";
--> statement-breakpoint
CREATE TRIGGER "players_role_audit_insert" AFTER INSERT ON "players"
FOR EACH ROW WHEN (NEW."role" <> 'member')
EXECUTE FUNCTION private.audit_player_role();
--> statement-breakpoint
REVOKE ALL ON FUNCTION private.audit_log_fill_actor_name(), private.audit_player_role() FROM public, anon, authenticated;
