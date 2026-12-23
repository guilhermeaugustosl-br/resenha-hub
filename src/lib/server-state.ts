/**
 * Estado real do servidor CS2 visto pelo site (sem banco, funções puras).
 *
 * De onde vem cada dado (MatchZy 0.8.15, conferido no código-fonte da versão):
 * - `get5_status` (RCON): matchid carregado, gamestate (warmup, knife, live,
 *   post_game...), placar e lado de cada time. O MatchZy NÃO informa quem deu
 *   .ready um por um (o campo "ready" é de todo mundo junto) nem quantos estão
 *   conectados (connected_clients volta -1).
 * - `status_json` (RCON, comando do CS2): lista de clientes com SteamID64 e se
 *   é bot. É o que diz quem está conectado. Se o servidor não responder nesse
 *   formato, o site mostra "conexão indisponível" em vez de inventar.
 * - Eventos HTTP do MatchZy (going_live, round_end, map_result, series_end):
 *   início oficial, placar e resultado. O MatchZy 0.8.15 não manda evento de
 *   entrada/saída de jogador (player_disconnect existe na classe, mas nunca é
 *   enviado).
 */

export type Get5Status = {
  gamestate: string;
  matchId: number | null;
  mapNumber: number | null;
  roundNumber: number | null;
  paused: boolean;
  team1: { side: "ct" | "t" | null; score: number; seriesScore: number } | null;
  team2: { side: "ct" | "t" | null; score: number; seriesScore: number } | null;
  ready: boolean | null;
};

/** Primeiro objeto JSON dentro da resposta do console (pode vir com outras linhas). */
function firstJson(out: string): unknown {
  const start = out.indexOf("{");
  if (start < 0) return null;
  let depth = 0;
  let inStr = false;
  for (let i = start; i < out.length; i++) {
    const c = out[i];
    if (inStr) {
      if (c === "\\") i++;
      else if (c === '"') inStr = false;
      continue;
    }
    if (c === '"') inStr = true;
    else if (c === "{") depth++;
    else if (c === "}" && --depth === 0) {
      try {
        return JSON.parse(out.slice(start, i + 1));
      } catch {
        return null;
      }
    }
  }
  return null;
}

const int = (v: unknown): number | null => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.trunc(n) : null;
};
const side = (v: unknown): "ct" | "t" | null => {
  const s = String(v ?? "").toLowerCase();
  return s === "ct" ? "ct" : s === "t" || s === "terrorist" ? "t" : null;
};

/** Lê a resposta do `get5_status` do MatchZy. Null se não veio JSON. */
export function parseGet5Status(out: string): Get5Status | null {
  const j = firstJson(out) as Record<string, unknown> | null;
  if (!j || typeof j.gamestate !== "string") return null;
  const team = (t: unknown) => {
    if (!t || typeof t !== "object") return null;
    const o = t as Record<string, unknown>;
    return {
      side: side(o.side),
      score: int(o.current_map_score) ?? 0,
      seriesScore: int(o.series_score) ?? 0,
    };
  };
  const t1 = j.team1 as Record<string, unknown> | undefined;
  return {
    gamestate: j.gamestate.toLowerCase(),
    matchId: int(j.matchid),
    mapNumber: int(j.map_number),
    roundNumber: int(j.round_number),
    paused: j.paused === true,
    team1: team(j.team1),
    team2: team(j.team2),
    ready: typeof t1?.ready === "boolean" ? t1.ready : null,
  };
}

const STEAM64_BASE = BigInt("76561197960265728");
const isSteam64 = (s: string) => /^7656119\d{10}$/.test(s);

export type Clients = { steamIds: string[]; bots: number };

/**
 * Quem está no servidor, pelo SteamID64. Aceita o `status_json` do CS2 (lista
 * de clientes) e, se não vier JSON, os IDs no formato [U:1:N] do `status`.
 * Bots e o GOTV não contam como jogador. Null = o servidor não informou.
 */
export function parseClients(out: string): Clients | null {
  const j = firstJson(out);
  if (j) {
    const found: Record<string, unknown>[] = [];
    const walk = (v: unknown) => {
      if (Array.isArray(v)) {
        for (const x of v)
          if (x && typeof x === "object" && Object.keys(x).some((k) => /steamid/i.test(k)))
            found.push(x as Record<string, unknown>);
          else walk(x);
      } else if (v && typeof v === "object") Object.values(v).forEach(walk);
    };
    walk(j);
    if (found.length || /clients|players/i.test(JSON.stringify(Object.keys(j as object)))) {
      const steamIds = new Set<string>();
      let bots = 0;
      for (const c of found) {
        const raw = String(c.steamid64 ?? c.steamid ?? c.steam_id ?? "");
        const bot =
          c.bot === true || c.is_bot === true || c.fakeplayer === true || /bot/i.test(raw);
        const hltv = c.hltv === true || c.is_hltv === true;
        if (hltv) continue;
        if (bot) bots++;
        else if (isSteam64(raw)) steamIds.add(raw);
      }
      return { steamIds: [...steamIds], bots };
    }
  }
  // Formato texto: "[U:1:12345]" → SteamID64.
  const ids = [...out.matchAll(/\[U:1:(\d{1,10})\]/g)].map((m) =>
    (STEAM64_BASE + BigInt(m[1])).toString(),
  );
  if (ids.length) {
    const bots = (out.match(/^\s*\d+\s+BOT\b/gim) ?? []).length;
    return { steamIds: [...new Set(ids)], bots };
  }
  return null;
}

// ---------- Presença dos jogadores da partida ----------

export type PresenceState = "waiting" | "connected" | "disconnected";
export type Presence = {
  state: PresenceState;
  /** Quando entrou no estado atual (ISO). */
  since: string;
  /** Quantas vezes já entrou no servidor nesta partida. */
  connects: number;
  /** Leituras seguidas sem o jogador na lista (só desconecta com 2). */
  missing: number;
};

export type ServerSnapshot = {
  at: string;
  /** Erro da última leitura (RCON fora, senha recusada...). */
  error?: string;
  /** Senha recusada: o site para de consultar até o organizador reenviar. */
  refused?: boolean;
  get5: Get5Status | null;
  /** false = o servidor não informou quem está conectado. */
  clientsKnown: boolean;
  bots: number;
  /** Conectados que não são da partida (não deveriam ficar: o MatchZy expulsa). */
  strangers: number;
  presence: Record<string, Presence>;
};

export type TimelineEvent = {
  kind: string;
  playerId?: string | null;
  detail?: string | null;
  dedupeKey: string;
};

/** Leituras seguidas sem o jogador antes de marcar desconectado (troca de mapa derruba todo mundo por segundos). */
export const MISSING_TO_DISCONNECT = 2;

/**
 * Junta a leitura nova com a anterior e diz o que mudou. Só muda presença com
 * dado real: se o servidor não listou os clientes, mantém o que já se sabia.
 */
export function nextSnapshot(
  prev: ServerSnapshot | null,
  roster: { playerId: string; steamId: string | null }[],
  read: { get5: Get5Status | null; clients: Clients | null; error?: string; refused?: boolean },
  now: Date,
  serverMatchId: number,
): { snapshot: ServerSnapshot; events: TimelineEvent[] } {
  const at = now.toISOString();
  const events: TimelineEvent[] = [];
  const presence: Record<string, Presence> = {};
  const inServer = new Set(read.clients?.steamIds ?? []);
  const rosterSteam = new Set(roster.map((r) => r.steamId).filter(Boolean) as string[]);

  for (const r of roster) {
    const old: Presence = prev?.presence?.[r.playerId] ?? {
      state: "waiting",
      since: at,
      connects: 0,
      missing: 0,
    };
    if (!read.clients || !r.steamId) {
      presence[r.playerId] = old;
      continue;
    }
    if (inServer.has(r.steamId)) {
      if (old.state === "connected") presence[r.playerId] = { ...old, missing: 0 };
      else {
        const connects = old.connects + 1;
        presence[r.playerId] = { state: "connected", since: at, connects, missing: 0 };
        events.push({
          kind: connects > 1 ? "player_reconnected" : "player_connected",
          playerId: r.playerId,
          dedupeKey: `conn:${r.playerId}:${connects}`,
        });
      }
    } else if (old.state === "connected") {
      const missing = old.missing + 1;
      if (missing >= MISSING_TO_DISCONNECT) {
        presence[r.playerId] = { ...old, state: "disconnected", since: at, missing };
        events.push({
          kind: "player_disconnected",
          playerId: r.playerId,
          dedupeKey: `disc:${r.playerId}:${old.connects}`,
        });
      } else presence[r.playerId] = { ...old, missing };
    } else presence[r.playerId] = { ...old, missing: 0 };
  }

  const real = roster.filter((r) => r.steamId);
  const allIn = real.length > 0 && real.every((r) => presence[r.playerId]?.state === "connected");
  const wasAllIn =
    real.length > 0 && real.every((r) => prev?.presence?.[r.playerId]?.state === "connected");
  if (read.clients && allIn && !wasAllIn)
    events.push({ kind: "all_connected", dedupeKey: `allin:${real.reduce((n, r) => n + presence[r.playerId].connects, 0)}` });

  // Mudanças de estado do MatchZy (só da nossa partida).
  const g = read.get5?.matchId === serverMatchId ? read.get5 : null;
  const pg = prev?.get5?.matchId === serverMatchId ? prev.get5 : null;
  if (g && g.gamestate !== pg?.gamestate) {
    const map = g.mapNumber ?? 0;
    if (g.gamestate === "warmup") events.push({ kind: "warmup", dedupeKey: `warmup:${map}` });
    if (g.gamestate === "knife") events.push({ kind: "knife", dedupeKey: `knife:${map}` });
    if (g.gamestate === "live") events.push({ kind: "live", dedupeKey: `live:${map}` });
  }
  if (g?.team1?.side && pg?.team1?.side && g.team1.side !== pg.team1.side && g.mapNumber === pg.mapNumber)
    events.push({
      kind: "sides_switched",
      detail: `${g.team1.score} x ${g.team2?.score ?? 0}`,
      dedupeKey: `sides:${g.mapNumber ?? 0}:${(g.team1.score ?? 0) + (g.team2?.score ?? 0)}`,
    });

  const strangers = read.clients
    ? read.clients.steamIds.filter((s) => !rosterSteam.has(s)).length
    : 0;
  return {
    snapshot: {
      at,
      ...(read.error ? { error: read.error } : {}),
      ...(read.refused ? { refused: true } : {}),
      get5: read.get5 ?? (read.error ? (prev?.get5 ?? null) : null),
      clientsKnown: !!read.clients,
      bots: read.clients?.bots ?? 0,
      strangers,
      presence,
    },
    events,
  };
}

// ---------- Fase da partida (o que a página mostra em destaque) ----------

export type MatchPhase =
  | "preparing"
  | "released"
  | "warmup"
  | "awaiting_ready"
  | "knife"
  | "going_live"
  | "live"
  | "paused"
  | "pending_result"
  | "confirmed"
  | "voided"
  | "cancelled";

export const phaseLabel: Record<MatchPhase, string> = {
  preparing: "Em preparação",
  released: "Partida liberada · aguardando jogadores",
  warmup: "Aquecimento · aguardando jogadores",
  awaiting_ready: "Aquecimento · aguardando .ready",
  knife: "Round faca",
  going_live: "Começando",
  live: "Partida em andamento",
  paused: "Partida pausada",
  pending_result: "Partida encerrada · resultado pendente",
  confirmed: "Resultado confirmado",
  voided: "Partida anulada",
  cancelled: "Lobby cancelado",
};

export function matchPhase(x: {
  lobbyStatus: string;
  released: boolean;
  winner: string | null;
  /** Já chegou going_live ou round_end do MatchZy (início confirmado pelo servidor). */
  wentLive: boolean;
  /** Chegou series_end ou todos os mapas têm placar. */
  ended: boolean;
  snapshot: ServerSnapshot | null;
  serverMatchId: number;
  realPlayers: number;
}): MatchPhase {
  if (x.lobbyStatus === "cancelled") return "cancelled";
  if (x.lobbyStatus === "finished") return x.winner ? "confirmed" : "voided";
  if (!x.released) return "preparing";
  if (x.ended) return "pending_result";
  const g = x.snapshot?.get5?.matchId === x.serverMatchId ? x.snapshot.get5 : null;
  if (g?.gamestate === "post_game") return "pending_result";
  if (g?.paused && (x.wentLive || g.gamestate === "live")) return "paused";
  if (g?.gamestate === "live" || (x.wentLive && !g)) return "live";
  if (g?.gamestate === "going_live") return "going_live";
  if (g?.gamestate === "knife" || g?.gamestate === "waiting_for_knife_decision") return "knife";
  if (x.wentLive) return "live";
  const connected = Object.values(x.snapshot?.presence ?? {}).filter((p) => p.state === "connected").length;
  if (g?.gamestate === "warmup" || connected > 0)
    return x.realPlayers > 0 && connected >= x.realPlayers ? "awaiting_ready" : "warmup";
  return "released";
}

/** Texto de cada evento da linha do tempo (nick entra no lugar de {p}). */
export const eventText: Record<string, string> = {
  released: "Partida liberada",
  server_resent: "Organizador reenviou a partida ao servidor",
  server_error: "Servidor: {d}",
  player_connected: "{p} conectou",
  player_reconnected: "{p} reconectou",
  player_disconnected: "{p} desconectou",
  all_connected: "Todos os jogadores conectados",
  warmup: "Aquecimento iniciado",
  knife: "Round faca",
  live: "Partida ao vivo",
  going_live: "Todos prontos: partida iniciada",
  round_end: "Fim do round {d}",
  sides_switched: "Troca de lados ({d})",
  map_result: "Mapa encerrado: {d}",
  series_end: "Partida encerrada: {d}",
  result_saved: "Resultado registrado",
  player_late: "{p} não entrou nos 5 min de aquecimento: perdeu pontos de comprometimento",
  auto_start: "Fim do aquecimento: partida iniciada pelo site",
  player_kicked: "{p} não entrou em 10 min e saiu da partida",
  complete_requested: "Pedido complete para a vaga de {p}",
  player_completed: "{p} completou o time",
  complete_paused: "Partida pausada até o substituto entrar",
  complete_unpaused: "Partida despausada: {d}",
  complete_unpause_vote: "{p} pediu para seguir sem o complete (.unpause)",
};

export function eventLine(kind: string, nick: string | null, detail: string | null): string {
  const t = eventText[kind] ?? kind;
  return t.replace("{p}", nick ?? "Jogador").replace("{d}", detail ?? "");
}
