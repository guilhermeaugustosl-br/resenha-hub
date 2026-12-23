"use server";

import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { getDb, schema } from "@/db";
import { requireLobbyManager, requirePlayer } from "@/lib/auth";
import { matchToken } from "@/lib/crypto";
import { checkGotv } from "@/lib/gotv";
import type { AnyDb } from "@/lib/lobby-db";
import { loadMatchCommand } from "@/lib/matchzy";
import { pollServer, recordTimeline, releaseMatchTx } from "@/lib/match-flow-db";
import { releasedText } from "@/lib/notifications";
import { notifyManyTx } from "@/lib/notifications-db";
import { configForMatch } from "@/lib/matchzy-db";
import { rconExecMany, REFUSED_MESSAGE } from "@/lib/rcon";
import { parseGet5Status } from "@/lib/server-state";
import { competitiveModeCommands, parsePluginsList, unloadBlockingCommands } from "@/lib/server-plugins";
import { serverOf, type Srv } from "@/lib/server-control";
import { logCommands } from "@/lib/server-log";
import { splitTeamsOnTs } from "@/lib/teamspeak-hooks";
import { siteOrigin } from "@/lib/site";
import type { FormState } from "./types";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Carrega a partida no MatchZy sem deixar o servidor preso a outra:
 * 1) lê o get5_status (e o GOTV) numa conexão;
 * 2) se a nossa partida já está carregada, não recarrega (nem no Reenviar):
 *    recarregar no mesmo mapa deixa quem já entrou no lado errado no 0.8.15;
 * 3) se é outra (ou não deu para saber), manda css_endmatch antes do
 *    matchzy_loadmatch_url. O MatchZy 0.8.15 recusa carregar uma partida nova
 *    com outra montada ("A match is already setup") e só escreve isso no log;
 *    aí expulsa quem não está na partida antiga. Foi o caso do Slayde (16/12).
 * Sem aquecimento com tempo: o MatchZy fica no warmup até todos darem .ready.
 */
async function loadSequence(
  srv: Srv,
  serverMatchId: number,
  command: string,
  force: boolean,
  logUrl: string,
): Promise<{ text: string; skipped: boolean }> {
  const [status, tvEnable, tvDelay, plugins] = await rconExecMany(srv.host, srv.port, srv.password, [
    "get5_status",
    "tv_enable",
    "tv_delay",
    "css_plugins list",
    // Chat do jogo para o site (.complete). Vale também no Reenviar.
    ...logCommands(logUrl),
  ]);
  const pluginList = parsePluginsList(plugins ?? "");
  const block = unloadBlockingCommands(pluginList);
  const comp = competitiveModeCommands(pluginList);
  const g = parseGet5Status(status ?? "");
  const gotv = await checkGotv(async (cmd) => (cmd === "tv_enable" ? tvEnable : tvDelay));
  const extra = gotv ? ` ${gotv}` : "";
  const ours = g?.matchId === serverMatchId && g.gamestate !== "none";
  if (ours && force && ["live", "knife", "going_live", "waiting_for_knife_decision"].includes(g.gamestate))
    throw new Error("A partida já começou no servidor; reenviar agora reiniciaria o jogo");
  // Já carregada (aquecimento): recarregar não ajuda e atrapalha. O 0.8.15 encerra
  // e monta de novo no mesmo mapa sem mover quem já está dentro para o time certo
  // (corrigido só no MatchZy 0.9.1). Foi o que aconteceu na partida 27 (17/12).
  if (ours)
    return {
      text: force
        ? `A partida já está carregada no servidor, não precisa reenviar. Quem entrou escolhe o lado do próprio time (o outro fica bloqueado) e digita .ready.${extra}`
        : `A partida já está carregada no servidor.${extra}`,
      skipped: true,
    };
  // GameModeManager em outro modo (retake, casual, DM): descarrega o retake e
  // põe no competitivo antes de montar, senão a config do modo briga com a
  // partida. Partida 29 (20/12) ficou presa no aquecimento até o Gui trocar na mão.
  await rconExecMany(srv.host, srv.port, srv.password, [...block.commands, ...comp, "css_endmatch", command]);
  const notes = [
    block.names.length ? `retake desligado (${block.names.join(", ")})` : "",
    comp.length ? "modo competitivo" : "",
  ].filter(Boolean);
  const off = notes.length ? ` Servidor ajustado: ${notes.join(", ")}.` : "";
  return { text: `Partida carregada no servidor.${off}${extra}`, skipped: false };
}

async function prepare(lobbyId: string) {
  const db = getDb();
  const [row] = await db
    .select({ match: schema.matches, lobby: schema.lobbies })
    .from(schema.lobbies)
    .innerJoin(schema.matches, eq(schema.matches.lobbyId, schema.lobbies.id))
    .where(eq(schema.lobbies.id, lobbyId))
    .limit(1);
  if (!row || row.lobby.status !== "live")
    return { error: "A partida precisa estar em jogo (veto ou sorteio feito)." } as const;
  const origin = await siteOrigin();
  const token = matchToken(row.match.serverMatchId);
  const check = await configForMatch(db as AnyDb, row.match.serverMatchId, `${origin}/api/matchzy/events`, token);
  if (!check.ok)
    return {
      error: check.missing?.length ? `Falta SteamID no perfil de: ${check.missing.join(", ")}.` : check.error,
    } as const;
  const command = loadMatchCommand(`${origin}/api/matchzy/match/${row.match.serverMatchId}`, token);
  const logUrl = `${origin}/api/matchzy/log/${row.match.serverMatchId}/${token}`;
  return { row, command, logUrl } as const;
}

/**
 * PARTIDA LIBERADA (organizador): uma ação só. Grava a liberação (uma vez),
 * carrega no servidor e manda todo mundo para a página da partida, onde cada
 * jogador tem o botão que abre o CS2 já conectando.
 */
export async function releaseMatch(_prev: FormState, form: FormData): Promise<FormState> {
  const lobbyId = String(form.get("id") ?? "");
  if (!UUID.test(lobbyId)) return { error: "Lobby inválido." };
  const me = await requireLobbyManager(lobbyId);
  if (!me) return { error: "Só o organizador que criou este lobby (ou um admin) pode fazer isso." };
  if (!process.env.SECRETS_KEY) return { error: "Falta a variável SECRETS_KEY na Vercel." };
  const p = await prepare(lobbyId);
  if ("error" in p) return { error: p.error };
  const db = getDb();
  const rel = await releaseMatchTx(db as AnyDb, lobbyId, me.id);
  if (!rel.ok) return { error: rel.error };
  if (rel.already) {
    revalidatePath(`/lobbies/${lobbyId}`);
    return { ok: "Esta partida já foi liberada.", href: `/partidas/${rel.matchId}` };
  }

  const roster = await db
    .select({ id: schema.matchPlayers.playerId })
    .from(schema.matchPlayers)
    .where(eq(schema.matchPlayers.matchId, rel.matchId));
  await notifyManyTx(db as AnyDb, roster.map((r) => r.id).filter((id) => id !== me.id), releasedText(rel.matchId));

  splitTeamsOnTs(lobbyId);

  let srv: Srv | null = null;
  try {
    srv = await serverOf(rel.serverId);
  } catch {
    srv = null;
  }
  let note = "";
  let command: string | undefined;
  if (!srv) {
    note = " O servidor não tem senha RCON cadastrada: cole o comando no console do painel.";
    command = p.command;
    await recordTimeline(db as AnyDb, rel.matchId, [
      { kind: "server_error", detail: "sem senha RCON no site; carregar pelo console", dedupeKey: "server_error:release" },
    ]);
  } else {
    try {
      const r = await loadSequence(srv, rel.serverMatchId, p.command, false, p.logUrl);
      note = ` ${r.text}`;
      await db
        .update(schema.matches)
        .set({ serverLoadedAt: new Date() })
        .where(eq(schema.matches.id, rel.matchId));
    } catch (e) {
      const msg = (e as Error).message;
      note = ` ${msg}. Cole o comando no console do painel.`;
      command = p.command;
      await recordTimeline(db as AnyDb, rel.matchId, [
        { kind: "server_error", detail: msg.slice(0, 120), dedupeKey: "server_error:release" },
      ]);
    }
  }
  revalidatePath(`/lobbies/${lobbyId}`);
  return {
    ok: `Partida liberada!${note}`,
    command,
    href: command ? undefined : `/partidas/${rel.matchId}`,
  };
}

/**
 * Ferramenta do organizador (antigo "Só carregar"): reenviar a partida ao
 * servidor depois de reiniciar o servidor ou trocar algo. Só depois da
 * liberação, nunca com a partida já rolando, e fica no audit_log.
 */
export async function resendToServer(_prev: FormState, form: FormData): Promise<FormState> {
  const lobbyId = String(form.get("id") ?? "");
  if (!UUID.test(lobbyId)) return { error: "Lobby inválido." };
  const me = await requireLobbyManager(lobbyId);
  if (!me) return { error: "Só o organizador que criou este lobby (ou um admin) pode fazer isso." };
  if (!process.env.SECRETS_KEY) return { error: "Falta a variável SECRETS_KEY na Vercel." };
  const p = await prepare(lobbyId);
  if ("error" in p) return { error: p.error };
  if (!p.row.match.releasedAt) return { error: "Libere a partida primeiro." };
  const db = getDb();
  const srv = await serverOf(p.row.lobby.serverId).catch(() => null);
  if (!srv)
    return { error: "O servidor não tem senha RCON cadastrada. Cole o comando no console do painel.", command: p.command };
  try {
    const r = await loadSequence(srv, p.row.match.serverMatchId, p.command, true, p.logUrl);
    if (r.skipped) return { ok: r.text };
    await db.update(schema.matches).set({ serverLoadedAt: new Date(), serverState: null }).where(eq(schema.matches.id, p.row.match.id));
    await db.insert(schema.auditLog).values({
      actorId: me.id,
      action: "match.server_resent",
      entity: "lobbies",
      entityId: lobbyId,
      data: { matchId: p.row.match.id },
    });
    await recordTimeline(db as AnyDb, p.row.match.id, [
      { kind: "server_resent", dedupeKey: `resent:${Date.now()}` },
    ]);
    revalidatePath(`/partidas/${p.row.match.id}`);
    return { ok: r.text };
  } catch (e) {
    return { error: `${(e as Error).message}. Cole o comando abaixo no console do painel.`, command: p.command };
  }
}

/**
 * A página da partida chama isto a cada poucos segundos enquanto está aberta.
 * O banco garante uma leitura de RCON por partida a cada 8 s, não importa
 * quantos jogadores estejam olhando. Devolve true se trouxe dado novo.
 */
export async function pollMatchServer(matchId: string): Promise<boolean> {
  await requirePlayer();
  if (!UUID.test(matchId) || !process.env.SECRETS_KEY) return false;
  const db = getDb();
  const [row] = await db
    .select({ serverId: schema.lobbies.serverId, lobbyId: schema.lobbies.id })
    .from(schema.matches)
    .innerJoin(schema.lobbies, eq(schema.lobbies.id, schema.matches.lobbyId))
    .where(and(eq(schema.matches.id, matchId), eq(schema.lobbies.status, "live")))
    .limit(1);
  if (!row) return false;
  const srv = await serverOf(row.serverId).catch(() => null);
  if (!srv) return false;
  const read = await pollServer(
    db as AnyDb,
    matchId,
    (cmds) => rconExecMany(srv.host, srv.port, srv.password, cmds),
    new Date(),
    REFUSED_MESSAGE.slice(0, 20),
  );
  // Quem entrou no TS atrasado vai para o canal do time (uma vez só por partida).
  if (read) splitTeamsOnTs(row.lobbyId, "new");
  return read;
}
