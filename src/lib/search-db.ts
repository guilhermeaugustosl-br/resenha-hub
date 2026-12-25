/** Busca rápida no banco: jogadores e partidas. Só devolve o que a tela mostra. */
import { and, asc, eq, exists, inArray, isNotNull, notExists, or, sql, type SQL } from "drizzle-orm";
import type { AnyPgColumn } from "drizzle-orm/pg-core";
import * as schema from "@/db/schema";
import { rolesText } from "./cs-roles";
import { listFinishedMatches } from "./history-db";
import type { AnyDb } from "./lobby-db";
import { mapsWon } from "./result";
import { cleanQuery, GROUP_LIMIT, MIN_QUERY, parseMatchQuery, squash, type MatchHit, type PlayerHit, type SearchResult } from "./search";

const ACCENTS = "áàâãäéèêëíìîïóòôõöúùûüçñ";
const PLAIN = "aaaaaeeeeiiiiooooouuuucn";

/** O mesmo que `squash` (search.ts), no Postgres. */
const squashed = (col: AnyPgColumn) =>
  sql`translate(lower(regexp_replace(${col}, '[[:space:]]+', '', 'g')), ${ACCENTS + ACCENTS.toUpperCase()}, ${PLAIN + PLAIN})`;

/** Posição do termo no texto (0 = não tem). Não é LIKE: "%" e "_" digitados são só letras. */
const position = (col: AnyPgColumn, term: string) => sql<number>`strpos(${squashed(col)}, ${term})`;
const contains = (col: AnyPgColumn, term: string) => sql`${position(col, term)} > 0`;

/** Jogadores ativos e reais, os que começam com o termo primeiro. Jogos e vitórias contam como no ranking. */
export async function searchPlayers(db: AnyDb, query: string): Promise<PlayerHit[]> {
  const p = schema.players;
  const mp = schema.matchPlayers;
  const m = schema.matches;
  const term = squash(query);
  if (term.length < MIN_QUERY) return [];
  const rows = await db
    .select({
      id: p.id,
      nickname: p.nickname,
      avatarUrl: p.avatarUrl,
      main: p.csRoleMain,
      alt: p.csRoleAlt,
      played: sql<number>`count(${m.id})::int`,
      wins: sql<number>`count(*) filter (where ${mp.team} = ${m.winner})::int`,
    })
    .from(p)
    .leftJoin(mp, eq(mp.playerId, p.id))
    .leftJoin(m, and(eq(m.id, mp.matchId), isNotNull(m.winner), eq(m.practice, false)))
    .where(and(eq(p.status, "active"), eq(p.isTest, false), contains(p.nickname, term)))
    .groupBy(p.id)
    .orderBy(asc(position(p.nickname, term)), sql`char_length(${p.nickname})`, asc(p.nickname))
    .limit(GROUP_LIMIT);
  return rows.map((r) => ({
    href: `/jogadores/${r.id}`,
    nickname: r.nickname,
    avatarUrl: r.avatarUrl,
    csRoles: rolesText({ main: r.main, alt: r.alt }),
    played: Number(r.played),
    wins: Number(r.wins),
  }));
}

/**
 * Partidas encerradas que casam com mapa, participante (os capitães dão nome ao
 * time), data e placar. Usa a consulta do histórico; partida com jogador de teste fica fora.
 */
export async function searchMatches(db: AnyDb, query: string, meId: string, now = new Date()): Promise<MatchHit[]> {
  const q = parseMatchQuery(query, now);
  if (!q) return [];
  const m = schema.matches;
  const mm = schema.matchMaps;
  const mp = schema.matchPlayers;
  const p = schema.players;
  const one = { x: sql`1` };

  // `in (select …)` e não `exists`: o Postgres monta cada lista uma vez, sem repetir por partida.
  const hasTerm = (term: string) =>
    or(
      inArray(m.id, db.select({ id: mp.matchId }).from(mp).innerJoin(p, eq(p.id, mp.playerId)).where(contains(p.nickname, term))),
      inArray(
        m.id,
        db
          .select({ id: mm.matchId })
          .from(mm)
          .innerJoin(schema.maps, eq(schema.maps.id, mm.mapId))
          .where(or(contains(schema.maps.name, term), contains(schema.maps.slug, term))),
      ),
    );

  const conds: (SQL | undefined)[] = [
    notExists(
      db
        .select(one)
        .from(mp)
        .innerJoin(p, eq(p.id, mp.playerId))
        .where(and(eq(mp.matchId, m.id), eq(p.isTest, true))),
    ),
  ];
  if (q.phrase) conds.push(q.words.length > 1 ? or(hasTerm(q.phrase), and(...q.words.map(hasTerm))) : hasTerm(q.phrase));
  if (q.score) {
    const [a, b] = q.score;
    const pair = (x: SQL | AnyPgColumn, y: SQL | AnyPgColumn) => sql`((${x} = ${a} and ${y} = ${b}) or (${x} = ${b} and ${y} = ${a}))`;
    // Placar de um mapa ou, na MD3, o da série (2 x 0).
    conds.push(
      or(
        exists(db.select(one).from(mm).where(and(eq(mm.matchId, m.id), pair(mm.scoreA, mm.scoreB)))),
        and(
          eq(m.format, "bo3"),
          exists(
            db
              .select(one)
              .from(mm)
              .where(eq(mm.matchId, m.id))
              .having(pair(sql`count(*) filter (where ${mm.scoreA} > ${mm.scoreB})`, sql`count(*) filter (where ${mm.scoreB} > ${mm.scoreA})`)),
          ),
        ),
      ),
    );
  }

  const { items } = await listFinishedMatches(db, { page: 1, from: q.from, to: q.to }, meId, {
    where: and(...conds),
    limit: GROUP_LIMIT,
  });
  if (!items.length) return [];

  // Quem casou com o texto, para a pessoa ver por que a partida apareceu.
  const terms = [...new Set([q.phrase, ...q.words])].filter(Boolean);
  const people = terms.length
    ? await db
        .select({ matchId: mp.matchId, nickname: p.nickname })
        .from(mp)
        .innerJoin(p, eq(p.id, mp.playerId))
        .where(and(inArray(mp.matchId, items.map((i) => i.id)), or(...terms.map((t) => contains(p.nickname, t)))))
        .orderBy(asc(p.nickname))
    : [];

  return items.map((it) => {
    const first = it.playerTeam ?? "A";
    const second = first === "A" ? "B" : "A";
    const single = it.format === "bo1" && it.maps[0]?.scoreA != null ? it.maps[0] : null;
    const score = single ? { A: single.scoreA, B: single.scoreB } : mapsWon(it.maps);
    const teams: [string, string] = [it.teamName[first], it.teamName[second]];
    return {
      href: `/partidas/${it.id}`,
      teams,
      score: [score[first], score[second]],
      won: it.playerTeam ? it.playerTeam === it.winner : null,
      firstWon: it.winner === first,
      format: it.format,
      maps: it.maps.map((x) => x.name),
      mapSlug: it.maps[0]?.slug ?? null,
      finishedAt: it.finishedAt.toISOString(),
      practice: it.practice,
      players: people
        .filter((x) => x.matchId === it.id && !teams.includes(x.nickname))
        .map((x) => x.nickname)
        .slice(0, 3),
    };
  });
}

export async function searchAll(db: AnyDb, raw: string, meId: string): Promise<SearchResult> {
  const query = cleanQuery(raw);
  const [players, matches] = await Promise.all([searchPlayers(db, query), searchMatches(db, query, meId)]);
  return { players, matches };
}
