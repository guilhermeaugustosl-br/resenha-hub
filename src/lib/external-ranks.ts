/**
 * Level da Faceit e pontos do Premier (CS2), buscados pelo SteamID64 público
 * que o próprio jogador informou no perfil.
 *
 * - Faceit: Data API oficial (https://docs.faceit.com/), precisa de
 *   FACEIT_API_KEY (chave "server side"), que fica só no servidor.
 * - Premier: a Valve não tem API. Usamos a API pública do Leetify
 *   (https://api-public-docs.cs-prod.leetify.com/), que exige LEETIFY_API_KEY
 *   (sem chave responde 401 para todo mundo). Só traz quem tem conta no
 *   Leetify. Também traz o level da Faceit, usado como reserva quando a chave
 *   da Faceit não estiver configurada. As regras deles limitam o cache a 8
 *   horas e pedem o crédito "Data Provided by Leetify" e "View on Leetify".
 *
 * Nunca pedimos nem guardamos login, senha ou token da Steam/Faceit.
 * As respostas ficam em cache por CACHE_SECONDS para não estourar limites.
 */

export const CACHE_SECONDS = 60 * 60 * 3;
const TIMEOUT_MS = 4000;

export type FaceitRank = {
  level: number;
  elo: number | null;
  nickname: string | null;
  url: string | null;
};

/**
 * Situação da consulta ao Leetify:
 * - "ok": o jogador tem perfil lá (mesmo que sem pontuação no Premier);
 * - "sem-conta": o Leetify respondeu que não conhece o jogador;
 * - "indisponivel": não deu para saber (sem chave, chave recusada, limite, queda).
 */
export type LeetifyStatus = "ok" | "sem-conta" | "indisponivel";

export type ExternalRanks = {
  faceit: FaceitRank | null;
  premier: number | null;
  leetify: LeetifyStatus;
  /** Chave da Faceit configurada no servidor. */
  faceitConfigured: boolean;
};

const STEAM64 = /^7656119[0-9]{10}$/;

const num = (x: unknown): number | null =>
  typeof x === "number" && Number.isFinite(x) ? x : null;
const str = (x: unknown): string | null => (typeof x === "string" && x ? x : null);
const obj = (x: unknown): Record<string, unknown> | null =>
  x && typeof x === "object" && !Array.isArray(x) ? (x as Record<string, unknown>) : null;

/** Resposta de GET /data/v4/players?game=cs2&game_player_id=... */
export function parseFaceitPlayer(json: unknown): FaceitRank | null {
  const p = obj(json);
  const cs2 = obj(obj(p?.games)?.cs2);
  const level = num(cs2?.skill_level);
  if (!p || level === null || level < 1 || level > 10) return null;
  const nickname = str(p.nickname);
  const rawUrl = str(p.faceit_url);
  // faceit_url vem com "{lang}" no lugar do idioma.
  const url =
    rawUrl?.startsWith("https://www.faceit.com/")
      ? rawUrl.replace("{lang}", "pt-br")
      : nickname
        ? `https://www.faceit.com/pt-br/players/${encodeURIComponent(nickname)}`
        : null;
  return { level, elo: num(cs2?.faceit_elo), nickname, url };
}

/** Resposta de GET /v3/profile?steam64_id=... do Leetify. */
export function parseLeetifyProfile(json: unknown): { premier: number | null; faceit: FaceitRank | null } | null {
  const p = obj(json);
  if (!p) return null;
  const ranks = obj(p.ranks);
  const premier = num(ranks?.premier);
  const level = num(ranks?.faceit);
  return {
    premier: premier !== null && premier > 0 ? Math.round(premier) : null,
    faceit:
      level !== null && level >= 1 && level <= 10
        ? { level, elo: num(ranks?.faceit_elo), nickname: null, url: null }
        : null,
  };
}

/**
 * Cor do level da Faceit, igual ao ícone do site deles:
 * 1 branco, 2-3 verde, 4-7 amarelo, 8-9 laranja, 10 vermelho.
 */
export function faceitLevelHex(level: number): string {
  if (level <= 1) return "#EEEEEE";
  if (level <= 3) return "#1CE400";
  if (level <= 7) return "#FFC800";
  if (level <= 9) return "#FF6309";
  return "#FE1F00";
}

/** Cor dos pontos do Premier (faixas de 5.000 do CS2). */
export function premierColor(points: number): string {
  if (points < 5000) return "border-zinc-400 text-zinc-200";
  if (points < 10000) return "border-sky-300 text-sky-200";
  if (points < 15000) return "border-blue-500 text-blue-300";
  if (points < 20000) return "border-violet-500 text-violet-300";
  if (points < 25000) return "border-fuchsia-500 text-fuchsia-300";
  if (points < 30000) return "border-red-500 text-red-400";
  return "border-amber-400 text-amber-300";
}

/** `status` 0 = rede ou tempo esgotado. */
async function getJson(url: string, headers: Record<string, string>): Promise<{ status: number; json: unknown }> {
  try {
    const res = await fetch(url, {
      headers: { Accept: "application/json", ...headers },
      signal: AbortSignal.timeout(TIMEOUT_MS),
      next: { revalidate: CACHE_SECONDS },
    });
    return { status: res.status, json: res.ok ? await res.json() : null };
  } catch {
    return { status: 0, json: null };
  }
}

async function fetchFaceit(steamId: string, key: string): Promise<FaceitRank | null> {
  const url = `https://open.faceit.com/data/v4/players?game=cs2&game_player_id=${steamId}`;
  return parseFaceitPlayer((await getJson(url, { Authorization: `Bearer ${key}` })).json);
}

async function fetchLeetify(steamId: string) {
  const key = process.env.LEETIFY_API_KEY;
  if (!key) return { status: "indisponivel" as const, profile: null };
  const url = `https://api-public.cs-prod.leetify.com/v3/profile?steam64_id=${steamId}`;
  const res = await getJson(url, { Authorization: `Bearer ${key}` });
  const profile = parseLeetifyProfile(res.json);
  if (profile) {
    // Sem `id` do Leetify, eles conhecem a Steam pelas partidas dos outros, mas a pessoa não tem conta.
    const semConta = obj(res.json)?.id === null && profile.premier === null;
    return { status: semConta ? ("sem-conta" as const) : ("ok" as const), profile };
  }
  if (res.status === 404) return { status: "sem-conta" as const, profile: null };
  // Sem isto, uma chave recusada parece "jogador sem conta" e ninguém percebe.
  console.warn(`[leetify] consulta falhou (status ${res.status})`);
  return { status: "indisponivel" as const, profile: null };
}

/** Só a situação da conta no Leetify, para o aviso de Meu perfil. */
export async function leetifyStatus(steamId: string): Promise<LeetifyStatus> {
  return STEAM64.test(steamId) ? (await fetchLeetify(steamId)).status : "indisponivel";
}

/** Busca Faceit e Premier em paralelo. Nunca lança erro: sem dado = null. */
export async function externalRanks(steamId: string | null): Promise<ExternalRanks> {
  const faceitKey = process.env.FACEIT_API_KEY || null;
  const empty: ExternalRanks = { faceit: null, premier: null, leetify: "indisponivel", faceitConfigured: !!faceitKey };
  if (!steamId || !STEAM64.test(steamId)) return empty;
  const [faceit, leetify] = await Promise.all([
    faceitKey ? fetchFaceit(steamId, faceitKey) : Promise.resolve(null),
    fetchLeetify(steamId),
  ]);
  return {
    faceit: faceit ?? leetify.profile?.faceit ?? null,
    premier: leetify.profile?.premier ?? null,
    leetify: leetify.status,
    faceitConfigured: !!faceitKey,
  };
}
