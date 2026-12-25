"use server";

import { revalidatePath } from "next/cache";
import { and, desc, eq, inArray } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { requireLobbyManager, requirePlayer } from "@/lib/auth";
import type { AnyDb } from "@/lib/lobby-db";
import { TS_NO_CHANNELS, TsError, withTs } from "@/lib/teamspeak";
import { confirmTsCode, isOnTs, linkByNickname, linkCandidates, placeTeams, requestTsCode, tsConfig, unlinkTs } from "@/lib/teamspeak-db";
import { splitTeamsOnTs } from "@/lib/teamspeak-hooks";
import { recado } from "@/lib/recado";
import type { FormState } from "./types";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const OFF = "O TeamSpeak ainda não está ligado ao site.";
const DOWN = "Não consegui falar com o TeamSpeak agora. Tente de novo em instantes.";

function problem(e: unknown): string {
  if (!(e instanceof TsError)) throw e;
  console.warn(`[teamspeak] ${e.message}`);
  return e.code === TS_NO_CHANNELS ? `${e.message}. Avise um admin.` : DOWN;
}

export type TsLinkState = {
  step: "find" | "pick" | "code";
  people?: { uid: string; nickname: string }[];
  uid?: string;
  nickname?: string;
  error?: string;
};

/** Ligou no meio de uma partida: já vai para o canal do time. */
async function afterLink(db: AnyDb, playerId: string) {
  const [playing] = await db
    .select({ lobbyId: schema.matches.lobbyId })
    .from(schema.matchPlayers)
    .innerJoin(schema.matches, eq(schema.matches.id, schema.matchPlayers.matchId))
    .innerJoin(schema.lobbies, eq(schema.lobbies.id, schema.matches.lobbyId))
    .where(and(eq(schema.matchPlayers.playerId, playerId), inArray(schema.lobbies.status, ["veto", "live"])))
    .orderBy(desc(schema.matches.createdAt))
    .limit(1);
  if (playing) splitTeamsOnTs(playing.lobbyId, "new");
  revalidatePath("/perfil");
}

/** O perfil pergunta de tempos em tempos, depois do botão, se a pessoa já entrou no TS. */
export async function checkTeamspeakEntry(): Promise<{ status: "waiting" | "linked" } | { status: "error"; error: string }> {
  const me = await requirePlayer();
  const db = getDb() as AnyDb;
  const cfg = await tsConfig(db);
  if (!cfg) return { status: "error", error: OFF };
  try {
    const r = await withTs(cfg, (ts) => linkByNickname(db, ts, me));
    if ("waiting" in r) return { status: "waiting" };
    if (!r.ok) return { status: "error", error: r.error };
    await afterLink(db, me.id);
    return { status: "linked" };
  } catch (e) {
    return { status: "error", error: problem(e) };
  }
}

/** Reserva, sem o botão: procurar no TS → escolher quem sou eu → digitar o código. */
export async function linkTeamspeak(prev: TsLinkState, form: FormData): Promise<TsLinkState> {
  const me = await requirePlayer();
  const db = getDb() as AnyDb;
  const cfg = await tsConfig(db);
  if (!cfg) return { step: "find", error: OFF };
  const intent = String(form.get("intent") ?? "find");
  try {
    if (intent === "code") {
      const code = String(form.get("code") ?? "").replace(/\D/g, "");
      if (code.length !== 6) return { ...prev, step: "code", error: "O código tem 6 números." };
      const r = await withTs(cfg, (ts) => confirmTsCode(db, ts, me.id, code));
      if (!r.ok) return { ...prev, step: "code", error: r.error };
      await afterLink(db, me.id);
      return { step: "find" };
    }
    if (intent === "pick") {
      const uid = String(form.get("uid") ?? "").slice(0, 64);
      const nickname = prev.people?.find((p) => p.uid === uid)?.nickname ?? prev.nickname;
      const r = await withTs(cfg, (ts) => requestTsCode(db, ts, me.id, uid));
      if (!r.ok) return { ...prev, error: r.error };
      return { step: "code", people: prev.people, uid, nickname };
    }
    const people = await withTs(cfg, (ts) => linkCandidates(db, ts, me.id));
    return people.length
      ? { step: "pick", people }
      : { step: "find", error: "Não achei ninguém no TeamSpeak. Entre no servidor e procure de novo." };
  } catch (e) {
    return { ...prev, error: problem(e) };
  }
}

/** "Conectado" ou "Desconectado" no perfil. Nulo quando o TS não respondeu: melhor não dizer nada. */
export async function amIOnTeamspeak(): Promise<boolean | null> {
  const me = await requirePlayer();
  const db = getDb() as AnyDb;
  const cfg = await tsConfig(db);
  if (!cfg) return null;
  try {
    return await withTs(cfg, (ts) => isOnTs(db, ts, me.id));
  } catch (e) {
    problem(e); // só registra: é um aviso na tela, não uma ação
    return null;
  }
}

export async function unlinkTeamspeak(): Promise<void> {
  const me = await requirePlayer();
  await unlinkTs(getDb() as AnyDb, me.id);
  await recado("TeamSpeak desligado", { tom: "neutro" });
  revalidatePath("/perfil");
}

/**
 * Botões da partida: o organizador puxa todo mundo; o jogador, só ele mesmo.
 */
export async function moveOnTeamspeak(_prev: FormState, form: FormData): Promise<FormState> {
  const me = await requirePlayer();
  const lobbyId = String(form.get("id") ?? "");
  if (!UUID.test(lobbyId)) return { error: "Lobby inválido. Recarregue a página." };
  const db = getDb() as AnyDb;
  const cfg = await tsConfig(db);
  if (!cfg) return { error: OFF };
  const everyone = form.get("who") === "all";
  if (everyone && !(await requireLobbyManager(lobbyId)))
    return { error: "Só o organizador deste lobby (ou um admin) pode puxar todo mundo." };
  const s = await withTs(cfg, (ts) =>
    placeTeams(db, ts, lobbyId, { mode: "all", only: everyone ? undefined : me.id }),
  );
  revalidatePath(`/lobbies/${lobbyId}`);
  if (!s) return { error: "Os times desta partida não estão mais valendo." };
  if (s.error) return { error: s.error.startsWith("Não achei") ? `${s.error}. Avise um admin.` : DOWN };
  if (everyone) {
    const n = s.placed.length;
    return { ok: n === 1 ? "1 jogador no canal do time." : `${n} jogadores no canal do time.` };
  }
  if (s.placed.includes(me.id)) return { ok: "Pronto, você está no canal do seu time." };
  return {
    error: s.offline.includes(me.id)
      ? "Você não está no TeamSpeak. Entre no servidor e tente de novo."
      : s.unlinked.includes(me.id)
        ? "Ligue seu TeamSpeak no perfil primeiro."
        : "Não consegui te mover agora. Tente de novo.",
  };
}
