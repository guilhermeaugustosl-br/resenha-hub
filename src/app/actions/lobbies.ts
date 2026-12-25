"use server";

import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { endOnServer } from "@/lib/server-control";
import { draftPickTx, resetParityTx, submitParityTx } from "@/lib/draft-db";
import { redirect } from "next/navigation";
import { getDb, schema } from "@/db";
import { withAuditTx } from "@/lib/audit";
import { requireLobbyManager, requirePlayer } from "@/lib/auth";
import { canJoinLobby, parseBrasiliaLocal } from "@/lib/lobby";
import {
  addToLobby,
  cancelLobbyTx,
  joinLobbyTx,
  leaveLobbyTx,
  type AnyDb,
} from "@/lib/lobby-db";
import {
  confirmTeamsTx,
  reshuffleTx,
  setCaptainTx,
  startBalancingTx,
  swapPlayersTx,
  undoBalancingTx,
} from "@/lib/match-db";
import { canManageLobby, canPickCaptains } from "@/lib/permissions";
import { agendaLobbyText, kickedText, lobbyOpenText } from "@/lib/notifications";
import { slotOf } from "@/lib/agenda";
import { slotVoterIds } from "@/lib/agenda-db";
import { notifyAllMembersTx, notifyManyTx } from "@/lib/notifications-db";
import { gatherOnTs, splitTeamsOnTs } from "@/lib/teamspeak-hooks";
import { startRematchTx } from "@/lib/rematch-db";
import { recado, recadoErro } from "@/lib/recado";
import { finishMatchTx, saveMapScoreTx } from "@/lib/result-db";
import {
  drawMapsTx,
  resetVetoTx,
  setVetoTimerTx,
  vetoMoveTx,
} from "@/lib/veto-db";
import { fieldErrors, lobbySchema } from "@/lib/validation";
import type { FormState } from "./types";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function idFrom(form: FormData, key = "id"): string | null {
  const v = String(form.get(key) ?? "");
  return UUID.test(v) ? v : null;
}

export async function createLobby(
  _prev: FormState,
  form: FormData,
): Promise<FormState> {
  const me = await requirePlayer("organizer");
  const parsed = lobbySchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { fields: fieldErrors(parsed.error) };
  if (parsed.data.iPlay && !canJoinLobby(me))
    return {
      fields: {
        iPlay: "Você ainda não tem SteamID64 no perfil, então não entra no lobby. Desmarque ou preencha o SteamID antes.",
      },
    };
  let scheduledAt: Date | null = null;
  if (parsed.data.scheduledAt) {
    scheduledAt = parseBrasiliaLocal(parsed.data.scheduledAt);
    if (!scheduledAt)
      return { fields: { scheduledAt: "Data e hora inválidas." } };
  }

  const db = getDb();
  const lobbyId = await db.transaction(async (tx) => {
    const [season] = await tx
      .select({ id: schema.seasons.id })
      .from(schema.seasons)
      .where(eq(schema.seasons.isActive, true))
      .limit(1);
    const [lobby] = await tx
      .insert(schema.lobbies)
      .values({
        createdBy: me.id,
        format: parsed.data.format,
        scheduledAt,
        serverId: parsed.data.serverId,
        practice: parsed.data.practice,
        // Treino fica fora de qualquer temporada.
        seasonId: parsed.data.practice ? null : (season?.id ?? null),
      })
      .returning();
    if (parsed.data.iPlay) await addToLobby(tx as AnyDb, lobby, me.id);
    // Lobby num horário da agenda: quem marcou recebe um aviso próprio
    // (marcar não garante vaga, tem que entrar no lobby).
    const slot = lobby.scheduledAt ? slotOf(lobby.scheduledAt) : null;
    const voters = slot ? (await slotVoterIds(tx as AnyDb, slot)).filter((id) => id !== me.id) : [];
    if (slot && voters.length)
      await notifyManyTx(tx as AnyDb, voters, agendaLobbyText({ lobbyId: lobby.id, slot, format: lobby.format }));
    // Sininho de todo mundo (menos de quem abriu e de quem já foi avisado pela agenda).
    await notifyAllMembersTx(
      tx as AnyDb,
      [me.id, ...voters],
      lobbyOpenText({
        lobbyId: lobby.id,
        creator: me.nickname,
        format: lobby.format,
        scheduledAt: lobby.scheduledAt,
      }),
    );
    await tx.insert(schema.auditLog).values({
      actorId: me.id,
      action: "lobby.created",
      entity: "lobbies",
      entityId: lobby.id,
      data: parsed.data.practice ? { practice: true } : undefined,
    });
    return lobby.id;
  });
  revalidatePath("/lobbies");
  revalidatePath("/agenda");
  await recado("Lobby criado");
  redirect(`/lobbies/${lobbyId}`);
}

/** "Bora mais uma": abre outro lobby com quem estava na partida que acabou. */
export async function startRematch(_prev: FormState, form: FormData): Promise<FormState> {
  const me = await requirePlayer("organizer");
  const id = idFrom(form);
  if (!id) return { error: "Partida inválida. Recarregue a página." };
  const r = await startRematchTx(getDb() as AnyDb, id, me);
  if (!r.ok) return { error: r.error };
  revalidatePath("/lobbies");
  await recado("Lobby novo aberto");
  redirect(`/lobbies/${r.lobbyId}`);
}

export async function joinLobby(form: FormData): Promise<void> {
  const me = await requirePlayer();
  const id = idFrom(form);
  if (!id) return;
  // Trava no servidor também: a tela já esconde o botão, mas uma aba antiga não passa.
  if (!canJoinLobby(me)) {
    revalidatePath(`/lobbies/${id}`);
    return;
  }
  const db = getDb();
  if (await joinLobbyTx(db as AnyDb, id, me.id)) {
    const lp = schema.lobbyPlayers;
    const [row] = await db
      .select({ waitlist: lp.waitlist })
      .from(lp)
      .where(and(eq(lp.lobbyId, id), eq(lp.playerId, me.id)))
      .limit(1);
    if (row?.waitlist) await recado("Você está na fila", { texto: "Se alguém sair, você sobe sozinho.", tom: "neutro" });
    else await recado("Você está no lobby");
  } else await recadoErro("Você já estava no lobby ou ele não aceita mais entrada.");
  revalidatePath(`/lobbies/${id}`);
}

export async function leaveLobby(form: FormData): Promise<void> {
  const me = await requirePlayer();
  const id = idFrom(form);
  if (!id) return;
  if (await leaveLobbyTx(getDb() as AnyDb, id, me.id)) await recado("Você saiu do lobby", { tom: "neutro" });
  else await recadoErro("Você já não estava no lobby ou ele não aceita mais mudança.");
  revalidatePath(`/lobbies/${id}`);
}

export async function kickFromLobby(form: FormData): Promise<void> {
  await requirePlayer("organizer");
  const id = idFrom(form);
  const playerId = idFrom(form, "playerId");
  if (!id || !playerId) return;
  const me = await requireLobbyManager(id);
  if (!me) return;
  const removed = await withAuditTx(
    getDb() as AnyDb,
    async (tx) => {
      const left = await leaveLobbyTx(tx, id, playerId);
      if (left && playerId !== me.id)
        await notifyManyTx(tx, [playerId], kickedText(id));
      return left;
    },
    (left) =>
      left && {
        actorId: me.id,
        action: "lobby.kicked",
        entity: "lobbies",
        entityId: id,
        data: { playerId },
      },
  );
  if (removed) await recado("Jogador removido", { tom: "neutro" });
  else await recadoErro("Esse jogador já não estava no lobby.");
  revalidatePath(`/lobbies/${id}`);
}

export async function cancelLobby(form: FormData): Promise<void> {
  const me = await requirePlayer("organizer");
  const id = idFrom(form);
  if (!id) return;
  const db = getDb();
  const [lobby] = await db
    .select()
    .from(schema.lobbies)
    .where(eq(schema.lobbies.id, id))
    .limit(1);
  // Organizador cancela os próprios lobbies; admin cancela qualquer um.
  if (!lobby || !canManageLobby(me, lobby)) return;
  const [released] = await db
    .select({ serverMatchId: schema.matches.serverMatchId, releasedAt: schema.matches.releasedAt })
    .from(schema.matches)
    .where(eq(schema.matches.lobbyId, id))
    .limit(1);
  // Status, partida anulada, avisos e audit_log na mesma transação.
  const done = await cancelLobbyTx(db as AnyDb, id, me.id);
  // Já foi ao servidor: tira do MatchZy, senão a próxima partida não carrega
  // e o servidor expulsa quem não estava nesta (bug do Slayde, 16/12).
  if (done && released?.releasedAt) {
    const serverId = lobby.serverId;
    after(async () => {
      console.info(`[matchzy] lobby ${id} cancelado: ${await endOnServer(serverId, released.serverMatchId)}`);
    });
  }
  if (done) {
    gatherOnTs(id);
    await recado("Lobby cancelado", { tom: "neutro" });
  } else await recadoErro("Este lobby já tinha acabado.");
  revalidatePath(`/lobbies/${id}`);
  revalidatePath("/lobbies");
}

// ---------- Etapa 3: montar times ----------

type TeamResult = { ok: true } | { ok: false; error: string };

async function teamAction(
  form: FormData,
  run: (id: string) => Promise<TeamResult>,
  {
    audit,
    data,
    onlyOwner,
    onOk,
    feito,
  }: {
    audit?: string;
    data?: Record<string, unknown>;
    onlyOwner?: boolean;
    onOk?: (id: string) => void;
    /** Título do card de "realizado". Sem ele, a mudança já aparece onde a pessoa tocou. */
    feito?: string;
  } = {},
) {
  await requirePlayer("organizer");
  const id = idFrom(form);
  if (!id) return;
  // Só o organizador que criou o lobby (ou um admin) mexe nele.
  const me = await requireLobbyManager(id);
  if (!me) return;
  // Capitães: só quem abriu o lobby escolhe (nem admin), pedido do Gui 14/12.
  if (onlyOwner) {
    const [lobby] = await getDb()
      .select({ createdBy: schema.lobbies.createdBy })
      .from(schema.lobbies)
      .where(eq(schema.lobbies.id, id))
      .limit(1);
    if (!lobby || !canPickCaptains(me, lobby)) return;
  }
  const r = await run(id);
  if (r.ok) onOk?.(id);
  if (r.ok && audit) {
    await getDb().insert(schema.auditLog).values({
      actorId: me.id,
      action: audit,
      entity: "lobbies",
      entityId: id,
      data,
    });
  }
  if (!r.ok) await recadoErro(r.error);
  else if (feito) await recado(feito);
  revalidatePath(`/lobbies/${id}`);
}

/**
 * "Montar times" com os dois capitães escolhidos por quem abriu o lobby
 * (pedido do Gui, 14/12). Devolve o erro para aparecer no formulário.
 */
export async function makeTeams(_prev: FormState, form: FormData): Promise<FormState> {
  await requirePlayer("organizer");
  const id = idFrom(form);
  if (!id) return { error: "Lobby inválido. Recarregue a página." };
  const c1 = idFrom(form, "captain1");
  const c2 = idFrom(form, "captain2");
  if (!c1 || !c2) return { error: "Escolha os 2 capitães." };
  if (c1 === c2) return { error: "Escolha dois capitães diferentes." };
  const me = await requireLobbyManager(id);
  const [lobby] = await getDb()
    .select({ createdBy: schema.lobbies.createdBy })
    .from(schema.lobbies)
    .where(eq(schema.lobbies.id, id))
    .limit(1);
  if (!me || !lobby || !canPickCaptains(me, lobby))
    return { error: "Só quem abriu o lobby escolhe os capitães e monta os times." };
  const mode = form.get("mode") === "draft" ? "draft" : "balanced";
  const r = await startBalancingTx(getDb() as AnyDb, id, Math.random, new Date(), [c1, c2], mode);
  if (r.ok) {
    await getDb().insert(schema.auditLog).values({
      actorId: me.id,
      action: "match.balanced",
      entity: "lobbies",
      entityId: id,
      data: { captains: [c1, c2], mode },
    });
  }
  if (r.ok) await recado(mode === "draft" ? "Draft começou" : "Times montados");
  revalidatePath(`/lobbies/${id}`);
  return r.ok ? { ok: mode === "draft" ? "Draft começou." : "Times montados." } : { error: r.error };
}

export async function reshuffleTeams(form: FormData): Promise<void> {
  await teamAction(form, (id) => reshuffleTx(getDb() as AnyDb, id), { feito: "Times refeitos" });
}

export async function swapTeamPlayers(form: FormData): Promise<void> {
  const fromA = idFrom(form, "fromA");
  const fromB = idFrom(form, "fromB");
  if (!fromA || !fromB) return;
  await teamAction(form, (id) =>
    swapPlayersTx(getDb() as AnyDb, id, fromA, fromB),
  );
}

export async function setTeamCaptain(form: FormData): Promise<void> {
  const playerId = idFrom(form, "playerId");
  if (!playerId) return;
  await teamAction(
    form,
    (id) => setCaptainTx(getDb() as AnyDb, id, playerId),
    { audit: "match.captain_set", data: { playerId }, onlyOwner: true },
  );
}

export async function confirmTeams(form: FormData): Promise<void> {
  await teamAction(
    form,
    (id) => confirmTeamsTx(getDb() as AnyDb, id),
    { audit: "match.teams_confirmed", onOk: splitTeamsOnTs, feito: "Times confirmados" },
  );
}

export async function undoTeams(form: FormData): Promise<void> {
  await teamAction(
    form,
    (id) => undoBalancingTx(getDb() as AnyDb, id),
    { audit: "match.teams_undone", feito: "Times desfeitos" },
  );
}

// ---------- Etapa 4: veto de mapas ----------

export async function vetoMove(form: FormData): Promise<void> {
  const me = await requirePlayer();
  const id = idFrom(form);
  if (!id) return;
  const mapId = idFrom(form, "mapId") ?? undefined;
  const sideRaw = String(form.get("side") ?? "");
  const side = sideRaw === "CT" || sideRaw === "T" ? sideRaw : undefined;
  // A vez que estava na tela. Sem ela (página aberta de antes), não vale.
  const turn = Number(form.get("turn") || NaN);
  // Só os dois capitães jogam (ninguém joga por eles; o timer cobre quem some).
  const r = await withAuditTx(
    getDb() as AnyDb,
    (tx) => vetoMoveTx(tx, id, { id: me.id }, { mapId, side, turn }),
    (r) =>
      r.ok &&
      !!r.done && {
        actorId: me.id,
        action: "match.veto_done",
        entity: "lobbies",
        entityId: id,
      },
  );
  // Deu certo: o mapa já muda na tela. Só o que não passou precisa de recado.
  if (!r.ok) await recadoErro(r.error);
  revalidatePath(`/lobbies/${id}`);
}

export async function resetVeto(form: FormData): Promise<void> {
  await teamAction(
    form,
    (id) => resetVetoTx(getDb() as AnyDb, id),
    { audit: "match.veto_reset", feito: "Veto recomeçado" },
  );
}

/** Organizador escolhe o tempo por jogada do veto (0 = sem timer). */
export async function setVetoTimer(form: FormData): Promise<void> {
  const seconds = Number(form.get("seconds"));
  if (!Number.isInteger(seconds)) return;
  await teamAction(
    form,
    (id) => setVetoTimerTx(getDb() as AnyDb, id, seconds),
    { audit: "match.veto_timer", feito: "Tempo do veto salvo" },
  );
}

export async function drawMatchMaps(form: FormData): Promise<void> {
  await teamAction(
    form,
    (id) => drawMapsTx(getDb() as AnyDb, id),
    { audit: "match.maps_drawn", feito: "Mapa sorteado" },
  );
}

// ---------- Etapa 5: resultado ----------

export async function saveMapScore(form: FormData): Promise<void> {
  const order = Number(form.get("order"));
  const a = Number(form.get("scoreA"));
  const b = Number(form.get("scoreB"));
  if (!Number.isInteger(order)) return;
  await teamAction(form, (id) =>
    saveMapScoreTx(getDb() as AnyDb, id, order, a, b),
    { feito: "Placar salvo" },
  );
}

export async function finishMatch(form: FormData): Promise<void> {
  await teamAction(
    form,
    (id) => finishMatchTx(getDb() as AnyDb, id),
    { audit: "match.finished", onOk: gatherOnTs, feito: "Partida encerrada" },
  );
  revalidatePath("/lobbies");
}

// ---------- Draft dos capitães ----------

/** Capitão manda o número do par ou ímpar (fica secreto até os dois mandarem). */
export async function submitParity(_prev: FormState, form: FormData): Promise<FormState> {
  const me = await requirePlayer();
  const id = idFrom(form);
  if (!id) return { error: "Lobby inválido. Recarregue a página." };
  const r = await submitParityTx(getDb() as AnyDb, id, me.id, Number(form.get("number")));
  revalidatePath(`/lobbies/${id}`);
  return r.ok ? { ok: r.revealed ? "Resultado revelado!" : "Número enviado. Esperando o outro capitão." } : { error: r.error };
}

/** Capitão da vez escolhe um jogador. */
export async function draftPick(_prev: FormState, form: FormData): Promise<FormState> {
  const me = await requirePlayer();
  const id = idFrom(form);
  const playerId = idFrom(form, "playerId");
  const matchId = idFrom(form, "matchId");
  const pickNo = Number(form.get("pickNo"));
  if (!id || !playerId || !matchId || !Number.isInteger(pickNo) || pickNo < 1)
    return { error: "Escolha inválida. Recarregue a página." };
  const r = await draftPickTx(getDb() as AnyDb, id, me.id, { playerId, matchId, pickNo });
  revalidatePath(`/lobbies/${id}`);
  return r.ok ? { ok: r.done ? "Times completos!" : "Escolhido." } : { error: r.error };
}

/** Organizador reinicia o par ou ímpar (só antes da 1ª escolha; vai para o audit_log). */
export async function resetParity(form: FormData): Promise<void> {
  const id = idFrom(form);
  if (!id) return;
  const me = await requireLobbyManager(id);
  if (!me) return;
  await resetParityTx(getDb() as AnyDb, id, me.id);
  revalidatePath(`/lobbies/${id}`);
}
