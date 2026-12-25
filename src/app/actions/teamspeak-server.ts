"use server";

import { revalidatePath } from "next/cache";
import { getDb, schema } from "@/db";
import { auditTx } from "@/lib/audit";
import { requirePlayer } from "@/lib/auth";
import type { AnyDb } from "@/lib/lobby-db";
import { setupTs, TS_DOWN, TS_NOT_TS3, TsError } from "@/lib/teamspeak";
import { saveTsServer } from "@/lib/teamspeak-db";
import { fieldErrors, teamspeakServerSchema } from "@/lib/validation";
import { recado } from "@/lib/recado";
import type { FormState } from "./types";

export type TsServerFormState = FormState & {
  /** O que foi digitado (menos a senha), para não perder quando dá erro. */
  values?: { address: string; queryPort: string; login: string };
};

function explain(e: unknown): string {
  if (!(e instanceof TsError)) throw e;
  console.warn(`[teamspeak] ligar servidor: ${e.message}`);
  if (e.code === TS_NOT_TS3)
    return "Essa porta não é a de query do TeamSpeak 3. Confira a porta no painel e se o servidor contratado é o TeamSpeak 3 (o TeamSpeak 6 usa outra conexão).";
  if (e.code === 520) return "O TeamSpeak recusou o usuário ou a senha. Copie de novo do painel.";
  if (e.code === 3329 || e.code === 3331)
    return "O TeamSpeak bloqueou novas tentativas por alguns minutos. Espere 10 minutos e tente de novo.";
  if (e.code === TS_DOWN) return `${e.message}. Confira o endereço e a porta de query, e se o servidor está ligado.`;
  return `${e.message}. Confira se o usuário tem acesso de administrador.`;
}

/** Liga o TS da comunidade: monta os canais e cria o usuário restrito do site. */
export async function connectTeamspeakServer(_prev: TsServerFormState, form: FormData): Promise<TsServerFormState> {
  const me = await requirePlayer("admin");
  const values = {
    address: String(form.get("address") ?? ""),
    queryPort: String(form.get("queryPort") ?? ""),
    login: String(form.get("login") ?? ""),
  };
  const parsed = teamspeakServerSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { fields: fieldErrors(parsed.error), values };
  if (!process.env.SECRETS_KEY) return { error: "Falta a variável SECRETS_KEY na Vercel.", values };
  const { address, queryPort, login, password } = parsed.data;

  let result: Awaited<ReturnType<typeof setupTs>>;
  try {
    result = await setupTs({ ...address, queryPort, login, password });
  } catch (e) {
    return { error: explain(e), values };
  }
  await getDb().transaction(async (t) => {
    const tx = t as AnyDb;
    await saveTsServer(tx, result.config);
    await auditTx(tx, {
      actorId: me.id,
      action: "teamspeak.connected",
      entity: "teamspeak_server",
      entityId: "1",
      data: { host: result.config.host },
    });
  });
  revalidatePath("/admin/servidores");
  const channels = result.created.length
    ? `Criei os canais ${result.created.join(" e ")}.`
    : "Os canais dos times já existiam.";
  return { ok: `TeamSpeak ligado. ${channels}` };
}

export async function disconnectTeamspeakServer(): Promise<void> {
  const me = await requirePlayer("admin");
  await getDb().transaction(async (t) => {
    const tx = t as AnyDb;
    const gone = await tx.delete(schema.teamspeakServer).returning({ host: schema.teamspeakServer.host });
    if (gone.length)
      await auditTx(tx, {
        actorId: me.id,
        action: "teamspeak.disconnected",
        entity: "teamspeak_server",
        entityId: "1",
        data: { host: gone[0].host },
      });
  });
  await recado("TeamSpeak desligado", { tom: "neutro" });
  revalidatePath("/admin/servidores");
}
