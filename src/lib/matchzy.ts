/**
 * Integração com o MatchZy 0.8.15: monta a config da partida (lida pelo
 * servidor via matchzy_loadmatch_url) e interpreta os eventos que ele manda
 * para matchzy_remote_log_url. Funções puras, sem banco.
 */
import { z } from "zod";
import { MAP_RULES } from "./history";
import type { Side, Team } from "./veto";

export const TOKEN_HEADER = "X-Resenha-Token";

export type ConfigInput = {
  serverMatchId: number;
  teamName: Record<Team, string>;
  /** Jogadores de cada time: SteamID64 → nick. */
  players: Record<Team, Record<string, string>>;
  maps: { slug: string; teamAStartSide: Side | null }[];
  eventsUrl: string;
  token: string;
  /** Worker das demos (src/lib/demos.ts); sem ele o servidor não envia a demo. */
  demoUploadUrl?: string | null;
  /**
   * Partida com jogadores de teste: o servidor só conhece os jogadores reais,
   * então ela começa sozinha quando eles entram, sem .ready (ver abaixo).
   */
  autoStart?: boolean;
};

/** Time A do site = team1 do MatchZy; B = team2. Lado nulo = faca. */
export function buildMatchConfig(c: ConfigInput) {
  const sides = c.maps.map((m) =>
    m.teamAStartSide === "CT"
      ? "team1_ct"
      : m.teamAStartSide === "T"
        ? "team1_t"
        : "knife",
  );
  // Nomes e valores de cvar não podem ter aspas nem ";" (o plugin executa como comando).
  const clean = (s: string) => s.replace(/["';\r\n]/g, "").slice(0, 32);
  const perTeam = Math.max(
    1,
    Object.keys(c.players.A).length,
    Object.keys(c.players.B).length,
  );
  return {
    matchid: c.serverMatchId,
    num_maps: c.maps.length,
    maplist: c.maps.map((m) => m.slug),
    map_sides: sides,
    skip_veto: true,
    clinch_series: true,
    players_per_team: perTeam,
    // Teste com 2 pessoas reais: cada time fica pronto quando os jogadores
    // reais dele entram, e a partida começa 10 s depois (matchzy_ready_mode 1).
    ...(c.autoStart ? { min_players_to_ready: perTeam } : {}),
    team1: { name: clean(`Time ${c.teamName.A}`), players: c.players.A },
    team2: { name: clean(`Time ${c.teamName.B}`), players: c.players.B },
    cvars: {
      matchzy_remote_log_url: c.eventsUrl,
      matchzy_remote_log_header_key: TOKEN_HEADER,
      matchzy_remote_log_header_value: c.token,
      // Voz liberada entre todos no aquecimento, no intervalo (inclusive o da
      // prorrogação) e no fim do mapa, como na Faceit. Cvar nativo do CS2; o
      // live.cfg do MatchZy põe 0 e estes cvars rodam logo depois dele.
      sv_auto_full_alltalk_during_warmup_half_end: "1",
      // Quem assiste pelo GOTV não ouve a call dos times (evita repassarem
      // informação). O tv_delay fica no server.cfg: mudar durante a partida
      // estraga a demo, segundo a documentação do MatchZy (ver gotv.ts).
      tv_relayvoice: "0",
      // Regras de rounds fixas (MR12, prorrogação MR3): o site usa as mesmas
      // para saber se o mapa terminou do jeito normal (history.ts, MAP_RULES).
      // Ficam aqui porque o GameModeManager da FireGames pode trocar a config.
      mp_maxrounds: String(MAP_RULES.maxRounds),
      mp_overtime_enable: "1",
      mp_overtime_maxrounds: String(MAP_RULES.overtimeMaxRounds),
      // Entrar direto no time: o CS2 escolhe um time sozinho 1 s depois da tela
      // de times (o padrão é 15 s, por isso aparecia a escolha de lado) e o
      // MatchZy move o jogador para o time dele na hora. O lado errado já fica
      // bloqueado pelo MatchZy (jointeam recusado).
      mp_force_pick_time: "1",
      // O MatchZy volta esses dois ao valor de antes quando a série acaba.
      ...(c.autoStart ? { matchzy_ready_mode: "1", matchzy_join_start_delay: "10" } : {}),
      // Demo do GOTV vai para o Worker do Cloudflare no fim de cada mapa (demos.ts).
      ...(c.demoUploadUrl
        ? {
            matchzy_demo_recording_enabled: "1",
            matchzy_demo_upload_url: c.demoUploadUrl,
            matchzy_demo_upload_header_key: TOKEN_HEADER,
            matchzy_demo_upload_header_value: c.token,
          }
        : {}),
    },
  };
}

/** Comando para o console do servidor (aspas em tudo, como pede o MatchZy). */
export function loadMatchCommand(configUrl: string, token: string): string {
  return `matchzy_loadmatch_url "${configUrl}" "${TOKEN_HEADER}" "${token}"`;
}

// ---------- Eventos ----------

const num = z.coerce.number().int().min(0).max(32767).catch(0);
const statsPlayer = z.object({
  steamid: z.coerce.string(),
  name: z.string().optional(),
  stats: z
    .object({
      kills: num,
      deaths: num,
      assists: num,
      damage: z.coerce.number().int().min(0).max(1_000_000).catch(0),
      headshot_kills: num,
      rounds_played: num,
      mvp: num.optional(),
      /** Rounds com os 5 abates (ace). */
      "5k": num.optional(),
      "1k": num.optional(),
      "2k": num.optional(),
      "3k": num.optional(),
      "4k": num.optional(),
      "1v1": num.optional(),
      "1v2": num.optional(),
      "1v3": num.optional(),
      "1v4": num.optional(),
      "1v5": num.optional(),
      first_kills_t: num.optional(),
      first_kills_ct: num.optional(),
      first_deaths_t: num.optional(),
      first_deaths_ct: num.optional(),
      /** Rounds com kill, assist, sobrevivência ou trade. */
      kast: num.optional(),
      utility_damage: z.coerce.number().int().min(0).max(1_000_000).catch(0).optional(),
      flash_assists: num.optional(),
      trade_kills: num.optional(),
    })
    .passthrough(),
});
const statsTeam = z
  .object({ score: num, players: z.array(statsPlayer).catch([]) })
  .passthrough();
const winner = z.object({ team: z.string() }).passthrough();
const base = { matchid: z.coerce.number().int().positive() };

export const matchzyEvent = z.discriminatedUnion("event", [
  z
    .object({
      event: z.literal("round_end"),
      ...base,
      map_number: num,
      /** Número do round no mapa (o MatchZy começa do 1). */
      round_number: num.optional(),
      team1: statsTeam,
      team2: statsTeam,
    })
    .passthrough(),
  z
    .object({
      event: z.literal("map_result"),
      ...base,
      map_number: num,
      team1: statsTeam,
      team2: statsTeam,
      winner,
    })
    .passthrough(),
  z
    .object({
      event: z.literal("series_end"),
      ...base,
      winner,
      team1_series_score: num,
      team2_series_score: num,
    })
    .passthrough(),
]);
export type MatchzyEvent = z.infer<typeof matchzyEvent>;

/** Só os eventos que o site usa; o resto é ignorado (mas aceito com 200). */
export function parseEvent(
  body: unknown,
): { known: MatchzyEvent } | { ignored: string } | { invalid: string } {
  if (!body || typeof body !== "object") return { invalid: "corpo vazio" };
  const name = String((body as { event?: unknown }).event ?? "");
  if (!["round_end", "map_result", "series_end"].includes(name))
    return { ignored: name };
  const r = matchzyEvent.safeParse(body);
  return r.success
    ? { known: r.data }
    : { invalid: r.error.issues[0]?.message ?? "formato" };
}

export function teamFromMatchzy(t: string): Team | null {
  return t === "team1" ? "A" : t === "team2" ? "B" : null;
}

/** Stats detalhadas de um jogador num mapa, prontas para o banco (o que faltar vira 0). */
export function detailStats(st: z.infer<typeof statsPlayer>["stats"]) {
  const v = (x: number | undefined) => x ?? 0;
  return {
    k1: v(st["1k"]),
    k2: v(st["2k"]),
    k3: v(st["3k"]),
    k4: v(st["4k"]),
    firstKills: Math.min(32767, v(st.first_kills_t) + v(st.first_kills_ct)),
    firstDeaths: Math.min(32767, v(st.first_deaths_t) + v(st.first_deaths_ct)),
    kastRounds: v(st.kast),
    clutchesWon: Math.min(32767, v(st["1v1"]) + v(st["1v2"]) + v(st["1v3"]) + v(st["1v4"]) + v(st["1v5"])),
    utilityDamage: v(st.utility_damage),
    flashAssists: v(st.flash_assists),
    tradeKills: v(st.trade_kills),
  };
}

/** Junta as stats dos mapas em totais da partida. */
export function aggregateStats(
  rows: {
    kills: number;
    deaths: number;
    assists: number;
    damage: number;
    headshotKills: number;
    roundsPlayed: number;
  }[],
) {
  const t = rows.reduce(
    (a, r) => ({
      kills: a.kills + r.kills,
      deaths: a.deaths + r.deaths,
      assists: a.assists + r.assists,
      damage: a.damage + r.damage,
      hs: a.hs + r.headshotKills,
      rounds: a.rounds + r.roundsPlayed,
    }),
    { kills: 0, deaths: 0, assists: 0, damage: 0, hs: 0, rounds: 0 },
  );
  return {
    kills: t.kills,
    deaths: t.deaths,
    assists: t.assists,
    adr: t.rounds ? Math.round((t.damage / t.rounds) * 10) / 10 : null,
    hsPct: t.kills ? Math.round((t.hs / t.kills) * 1000) / 10 : null,
  };
}

/**
 * Eventos cujo corpo vale guardar. map_result e series_end bastam para refazer
 * o resultado. Os de round (kills, fim de round, bomba) servem para calcular do
 * nosso lado o que o MatchZy manda zerado (KAST, first kill, trade) e também
 * RWS e Swing (RH-BL-45). São uns 300 por partida, cerca de 300 KB.
 */
export const KEEP_PAYLOAD = new Set([
  "map_result",
  "series_end",
  "going_live",
  "round_start",
  "round_end",
  "player_death",
  "bomb_planted",
  "bomb_defused",
  "bomb_exploded",
]);

/** Campos que identificam o evento no log, lidos sem validar o resto do corpo. */
export function eventMeta(body: unknown): {
  event: string;
  mapNumber: number | null;
  roundNumber: number | null;
} {
  const b = (body ?? {}) as Record<string, unknown>;
  const small = (v: unknown) => {
    const n = Number(v);
    return Number.isInteger(n) && n >= 0 && n <= 32767 ? n : null;
  };
  return {
    event: String(b.event ?? "").slice(0, 40),
    mapNumber: small(b.map_number),
    roundNumber: small(b.round_number),
  };
}
