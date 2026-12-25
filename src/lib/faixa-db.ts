/** Leitura da faixa do mix ao vivo. Só lê: prazo de check-in e de veto continuam com a página do lobby. */
import { and, asc, eq, gt, inArray, or, sql } from "drizzle-orm";
import * as schema from "@/db/schema";
import { checkinIsOpen } from "./discipline";
import { draftView } from "./draft-db";
import { ANTES_MS, ESQUECIDO_MS, RESULTADO_MS, escolherLobby, montarFaixa, type DadosFaixa, type Faixa } from "./faixa";
import { checkinBlocker, type AnyDb } from "./lobby-db";
import { getSettings } from "./penalties-db";
import { turnDeadline, vetoState } from "./veto";
import { loadVeto, poolIds } from "./veto-db";

/** O mix que a pessoa está jogando (ou vai jogar já já), ou null. */
export async function faixaDoMix(db: AnyDb, meId: string, agora = new Date()): Promise<Faixa | null> {
  const l = schema.lobbies;
  const lp = schema.lobbyPlayers;
  const m = schema.matches;
  const mp = schema.matchPlayers;
  // Datas como texto: comparadas com uma expressão, o postgres-js não converte Date.
  const ts = (ms: number) => sql`${new Date(ms).toISOString()}::timestamptz`;
  const quando = sql`coalesce(${l.scheduledAt}, ${l.createdAt})`;
  const t = agora.getTime();
  const rows = await db
    .select({
      lobby: l,
      match: m,
      waitlist: lp.waitlist,
      checkedInAt: lp.checkedInAt,
      checkinDueAt: lp.checkinDueAt,
      team: mp.team,
      confirmados: sql<number>`(select count(*)::int from lobby_players x where x.lobby_id = ${l.id} and not x.waitlist)`,
      prontos: sql<number>`(select count(*)::int from lobby_players x where x.lobby_id = ${l.id} and not x.waitlist and x.checked_in_at is not null)`,
      naFrente: sql<number>`(select count(*)::int from lobby_players x where x.lobby_id = ${l.id} and x.waitlist and x.joined_at < ${lp.joinedAt})`,
    })
    .from(lp)
    .innerJoin(l, eq(l.id, lp.lobbyId))
    .leftJoin(m, eq(m.lobbyId, l.id))
    .leftJoin(mp, and(eq(mp.matchId, m.id), eq(mp.playerId, meId)))
    .where(
      and(
        eq(lp.playerId, meId),
        or(
          and(
            inArray(l.status, ["open", "full", "balancing", "veto", "live"]),
            sql`${quando} between ${ts(t - ESQUECIDO_MS)} and ${ts(t + ANTES_MS)}`,
          ),
          and(eq(l.status, "finished"), gt(m.finishedAt, new Date(t - RESULTADO_MS))),
        ),
      ),
    );

  const dados = rows.map((r): DadosFaixa => {
    const x = r.match;
    return {
      lobby: r.lobby,
      confirmados: r.confirmados,
      prontos: r.prontos,
      eu: {
        fila: r.waitlist ? r.naFrente + 1 : null,
        pronto: !!r.checkedInAt,
        prazo: r.checkinDueAt,
        team: r.team,
        capitao: x?.captainA === meId ? "A" : x?.captainB === meId ? "B" : null,
      },
      match: x && {
        id: x.id,
        liberada: !!x.releasedAt,
        placar: x.liveScoreA !== null && x.liveScoreB !== null ? { A: x.liveScoreA, B: x.liveScoreB } : null,
        vencedor: x.winner,
        encerradaEm: x.finishedAt,
      },
    };
  });
  const d = escolherLobby(dados, agora);
  if (!d) return null;
  const row = rows.find((r) => r.lobby.id === d.lobby.id)!;
  const { lobby, match } = row;

  // O resto só é lido na etapa que usa.
  if (lobby.status === "full" && !match && d.eu.fila === null) {
    const s = await getSettings(db);
    const aberto = checkinIsOpen(agora, lobby.scheduledAt, s);
    d.checkin = {
      aberto,
      abreEm: lobby.scheduledAt && new Date(lobby.scheduledAt.getTime() - s.checkinLeadMinutes * 60_000),
      pausado: aberto && !!(await checkinBlocker(db, lobby, agora)),
    };
  }
  if (match && (lobby.status === "balancing" || lobby.status === "veto")) {
    const caps = [match.captainA, match.captainB].filter((id): id is string => !!id);
    const nomes = caps.length
      ? await db.select({ id: schema.players.id, nick: schema.players.nickname }).from(schema.players).where(inArray(schema.players.id, caps))
      : [];
    const nick = (id: string | null) => nomes.find((n) => n.id === id)?.nick ?? null;
    d.capitaes = { A: nick(match.captainA), B: nick(match.captainB) };
  }
  if (match && lobby.status === "balancing" && match.teamMode === "draft") {
    const v = await draftView(db, match.id, null);
    d.draft = v && { fase: v.phase, vez: v.turn, escolheu: v.chosen };
  }
  if (match?.vetoStarts && lobby.status === "veto") {
    const [pool, jogadas] = await Promise.all([poolIds(db), loadVeto(db, match.id)]);
    const { next } = vetoState(match.format, match.vetoStarts, pool, jogadas);
    d.veto = {
      vez: next?.team ?? null,
      prazo: next && turnDeadline(match.vetoTurnStartedAt, match.vetoTurnSeconds, next.index),
    };
  }
  if (match && lobby.status === "finished" && d.match) {
    const mapas = await db
      .select({ a: schema.matchMaps.scoreA, b: schema.matchMaps.scoreB })
      .from(schema.matchMaps)
      .where(eq(schema.matchMaps.matchId, match.id))
      .orderBy(asc(schema.matchMaps.order));
    d.match.placar = placarFinal(mapas);
  }
  return montarFaixa(d, agora);
}

/** Um mapa: rounds. Série: mapas ganhos por time. */
function placarFinal(mapas: { a: number | null; b: number | null }[]) {
  const jogados = mapas.filter((x): x is { a: number; b: number } => x.a !== null && x.b !== null);
  if (!jogados.length) return null;
  if (jogados.length === 1) return { A: jogados[0].a, B: jogados[0].b };
  return { A: jogados.filter((x) => x.a > x.b).length, B: jogados.filter((x) => x.b > x.a).length };
}
