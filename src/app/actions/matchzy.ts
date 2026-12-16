"use server";

import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { getDb, schema } from "@/db";
import { requireLobbyManager, requirePlayer } from "@/lib/auth";
import { decryptSecret, matchToken } from "@/lib/crypto";
import { autoStartMatch } from "@/lib/autostart";
import { checkGotv } from "@/lib/gotv";
import type { AnyDb } from "@/lib/lobby-db";
import { loadMatchCommand } from "@/lib/matchzy";
import { releasedText } from "@/lib/notifications";
import { notifyManyTx } from "@/lib/notifications-db";
import { configForMatch } from "@/lib/matchzy-db";
import { rconExec, rconExecMany } from "@/lib/rcon";
import { siteOrigin } from "@/lib/site";
import type { FormState } from "./types";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Manda a partida para o servidor: o MatchZy busca a config no site (times,
 * mapas, lados) e passa a mandar os eventos de volta. Se o RCON falhar,
 * devolve o comando para o organizador colar no console do painel.
 */
export async function loadOnServer(
  _prev: FormState,
  form: FormData,
): Promise<FormState> {
  const me = await requirePlayer("organizer");
  const lobbyId = String(form.get("id") ?? "");
  // "release" = Partida liberada: carrega, aquece 30 s e começa no round faca.
  const release = form.get("mode") === "release";
  if (!UUID.test(lobbyId)) return { error: "Lobby inválido." };
  if (!(await requireLobbyManager(lobbyId)))
    return { error: "Só o organizador que criou este lobby (ou um admin) pode fazer isso." };
  if (!process.env.SECRETS_KEY)
    return { error: "Falta a variável SECRETS_KEY na Vercel." };

  const db = getDb();
  const [row] = await db
    .select({
      match: schema.matches,
      lobby: schema.lobbies,
      server: schema.gameServers,
    })
    .from(schema.lobbies)
    .innerJoin(schema.matches, eq(schema.matches.lobbyId, schema.lobbies.id))
    .leftJoin(
      schema.gameServers,
      eq(schema.gameServers.id, schema.lobbies.serverId),
    )
    .where(eq(schema.lobbies.id, lobbyId))
    .limit(1);
  if (!row || row.lobby.status !== "live")
    return {
      error: "A partida precisa estar em jogo (veto ou sorteio feito).",
    };

  const origin = await siteOrigin();
  const token = matchToken(row.match.serverMatchId);
  const check = await configForMatch(
    db as AnyDb,
    row.match.serverMatchId,
    `${origin}/api/matchzy/events`,
    token,
  );
  if (!check.ok) {
    return {
      error: check.missing?.length
        ? `Falta SteamID no perfil de: ${check.missing.join(", ")}.`
        : check.error,
    };
  }
  const command = loadMatchCommand(
    `${origin}/api/matchzy/match/${row.match.serverMatchId}`,
    token,
  );

  const srv = row.server;
  if (!srv) return { error: "Este lobby não tem servidor definido.", command };
  if (!srv.rconPasswordEnc)
    return {
      error:
        "O servidor não tem senha RCON cadastrada. Cole o comando abaixo no console do painel.",
      command,
    };

  const password = decryptSecret(srv.rconPasswordEnc).trim();
  try {
    // Uma conexão só: confere o GOTV (antes de trocar de mapa) e carrega a
    // partida. Se a senha for recusada, para aqui e não tenta de novo, para
    // o servidor não banir o IP do site.
    const [tvEnable, tvDelay, out] = await rconExecMany(
      srv.host,
      srv.port,
      password,
      ["tv_enable", "tv_delay", command],
    );
    const gotv = await checkGotv(async (cmd) =>
      cmd === "tv_enable" ? tvEnable : tvDelay,
    );
    const extra = gotv ? ` ${gotv}` : "";
    await db
      .update(schema.matches)
      .set({ serverLoadedAt: new Date() })
      .where(eq(schema.matches.id, row.match.id));
    await db.insert(schema.auditLog).values({
      actorId: me.id,
      action: release ? "match.server_released" : "match.server_loaded",
      entity: "lobbies",
      entityId: lobbyId,
    });
    revalidatePath(`/lobbies/${lobbyId}`);
    if (release) {
      const matchId = row.match.id;
      const roster = await db
        .select({ id: schema.matchPlayers.playerId })
        .from(schema.matchPlayers)
        .where(eq(schema.matchPlayers.matchId, matchId));
      await notifyManyTx(
        db as AnyDb,
        roster.map((r) => r.id),
        releasedText(lobbyId),
      );
      after(async () => {
        const result = await autoStartMatch(
          (cmd) => rconExec(srv.host, srv.port, password, cmd),
          {
            map: check.config.maplist[0],
            warmupSeconds: 30,
            stillWanted: async () => {
              const [now] = await db
                .select({ status: schema.lobbies.status })
                .from(schema.lobbies)
                .innerJoin(
                  schema.matches,
                  eq(schema.matches.lobbyId, schema.lobbies.id),
                )
                .where(eq(schema.matches.id, matchId))
                .limit(1);
              return now?.status === "live";
            },
          },
        );
        console.info(`[matchzy] lobby ${lobbyId}: ${result}`);
      });
      return {
        ok: `Partida liberada! Assim que o mapa carregar, o servidor dá 30 s de aquecimento e começa o round faca.${extra}`,
      };
    }
    // A resposta do console ajuda a ver erro do plugin (ex.: partida já carregada).
    const reply = out.trim().split("\n").slice(-3).join(" ").slice(0, 300);
    return {
      ok: `Comando enviado ao servidor.${reply ? ` Resposta: ${reply}` : ""}${extra}`,
    };
  } catch (e) {
    return {
      error: `${(e as Error).message}. Cole o comando abaixo no console do painel${release ? " e, depois do aquecimento, mande css_start" : ""}.`,
      command,
    };
  }
}
