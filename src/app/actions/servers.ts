"use server";

import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { getDb, schema } from "@/db";
import { requirePlayer } from "@/lib/auth";
import { encryptSecret } from "@/lib/crypto";
import { fieldErrors, serverSchema } from "@/lib/validation";
import type { FormState } from "./types";

export async function createServer(_prev: FormState, form: FormData): Promise<FormState> {
  const me = await requirePlayer("admin");
  const parsed = serverSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { fields: fieldErrors(parsed.error) };
  const { name, host, port, password } = parsed.data;

  let passwordEnc: string | null = null;
  if (password) {
    if (!process.env.SECRETS_KEY) {
      return { error: "Falta configurar a variável SECRETS_KEY na Vercel para guardar senhas com segurança." };
    }
    passwordEnc = encryptSecret(password);
  }
  const db = getDb();
  const [srv] = await db.insert(schema.gameServers).values({ name, host, port, passwordEnc }).returning({ id: schema.gameServers.id });
  await db.insert(schema.auditLog).values({ actorId: me.id, action: "server.created", entity: "game_servers", entityId: srv.id });
  revalidatePath("/admin/servidores");
  return { ok: "Servidor cadastrado." };
}

export async function toggleServer(form: FormData): Promise<void> {
  const me = await requirePlayer("admin");
  const id = String(form.get("id") ?? "");
  if (!/^[0-9a-f-]{36}$/i.test(id)) return;
  const db = getDb();
  const [srv] = await db.select().from(schema.gameServers).where(eq(schema.gameServers.id, id)).limit(1);
  if (!srv) return;
  await db.update(schema.gameServers).set({ isActive: !srv.isActive }).where(eq(schema.gameServers.id, id));
  await db.insert(schema.auditLog).values({
    actorId: me.id,
    action: srv.isActive ? "server.disabled" : "server.enabled",
    entity: "game_servers",
    entityId: id,
  });
  revalidatePath("/admin/servidores");
}
