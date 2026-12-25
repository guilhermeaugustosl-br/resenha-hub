"use server";

import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { getDb, schema } from "@/db";
import { auditTx } from "@/lib/audit";
import { requirePlayer } from "@/lib/auth";
import { encryptSecret } from "@/lib/crypto";
import type { AnyDb } from "@/lib/lobby-db";
import { fieldErrors, serverSchema } from "@/lib/validation";
import { recado } from "@/lib/recado";
import type { FormState } from "./types";

export async function createServer(
  _prev: FormState,
  form: FormData,
): Promise<FormState> {
  const me = await requirePlayer("admin");
  const parsed = serverSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { fields: fieldErrors(parsed.error) };
  const { name, host, port, password } = parsed.data;

  let passwordEnc: string | null = null;
  if (password) {
    if (!process.env.SECRETS_KEY) {
      return {
        error:
          "Falta configurar a variável SECRETS_KEY na Vercel para guardar senhas com segurança.",
      };
    }
    passwordEnc = encryptSecret(password);
  }
  await getDb().transaction(async (t) => {
    const tx = t as AnyDb;
    const [srv] = await tx
      .insert(schema.gameServers)
      .values({ name, host, port, passwordEnc })
      .returning({ id: schema.gameServers.id });
    await auditTx(tx, {
      actorId: me.id,
      action: "server.created",
      entity: "game_servers",
      entityId: srv.id,
      data: { name },
    });
  });
  revalidatePath("/admin/servidores");
  return { ok: "Servidor cadastrado." };
}

export async function toggleServer(form: FormData): Promise<void> {
  const me = await requirePlayer("admin");
  const id = String(form.get("id") ?? "");
  if (!/^[0-9a-f-]{36}$/i.test(id)) return;
  const db = getDb();
  const [srv] = await db
    .select()
    .from(schema.gameServers)
    .where(eq(schema.gameServers.id, id))
    .limit(1);
  if (!srv) return;
  await db.transaction(async (t) => {
    const tx = t as AnyDb;
    await tx
      .update(schema.gameServers)
      .set({ isActive: !srv.isActive })
      .where(eq(schema.gameServers.id, id));
    await auditTx(tx, {
      actorId: me.id,
      action: srv.isActive ? "server.disabled" : "server.enabled",
      entity: "game_servers",
      entityId: id,
    });
  });
  await recado(srv.isActive ? "Servidor desativado" : "Servidor ativado", { tom: srv.isActive ? "neutro" : "ok" });
  revalidatePath("/admin/servidores");
}

/** Troca a senha do servidor e/ou a senha RCON. Campo em branco mantém o que já está salvo. */
export async function updateServerSecrets(
  _prev: FormState,
  form: FormData,
): Promise<FormState> {
  const me = await requirePlayer("admin");
  const id = String(form.get("id") ?? "");
  if (!/^[0-9a-f-]{36}$/i.test(id)) return { error: "Servidor inválido." };
  const password = String(form.get("password") ?? "");
  // Copiar do painel às vezes traz espaço ou quebra de linha junto.
  const rcon = String(form.get("rcon") ?? "").trim();
  const clearPassword = form.get("clearPassword") === "on";
  if (password.length > 64 || rcon.length > 128)
    return { error: "Senha longa demais." };
  if ((password || rcon) && !process.env.SECRETS_KEY)
    return { error: "Falta a variável SECRETS_KEY na Vercel." };

  const patch: { passwordEnc?: string | null; rconPasswordEnc?: string } = {};
  if (clearPassword) patch.passwordEnc = null;
  else if (password) patch.passwordEnc = encryptSecret(password);
  if (rcon) patch.rconPasswordEnc = encryptSecret(rcon);
  if (!Object.keys(patch).length) return { error: "Nada para mudar." };

  await getDb().transaction(async (t) => {
    const tx = t as AnyDb;
    await tx
      .update(schema.gameServers)
      .set(patch)
      .where(eq(schema.gameServers.id, id));
    await auditTx(tx, {
      actorId: me.id,
      action: "server.secrets_updated",
      entity: "game_servers",
      entityId: id,
      data: {
        password: clearPassword ? "removida" : password ? "trocada" : "mantida",
        rcon: rcon ? "trocada" : "mantida",
      },
    });
  });
  revalidatePath("/admin/servidores");
  return { ok: "Salvo." };
}
