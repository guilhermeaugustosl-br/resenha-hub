/**
 * Foto de perfil dos jogadores.
 *
 * Duas origens possíveis, sempre guardadas em players.avatar_url:
 * - Upload: o navegador recorta e reduz a foto para AVATAR_SIZE px (WebP ou
 *   JPEG) e o servidor confere tamanho e os bytes do arquivo antes de salvar
 *   no Supabase Storage (bucket público AVATAR_BUCKET, nome aleatório).
 * - Steam: foto pública do perfil Steam, achada pelo SteamID64 que o próprio
 *   jogador informou. Nunca pedimos login da Steam.
 */

export const AVATAR_BUCKET = "avatars";
/** Lado do quadrado gerado no navegador. */
export const AVATAR_SIZE = 256;
/** Limite no servidor (a foto reduzida costuma ter 10 a 40 KB). */
export const MAX_AVATAR_BYTES = 512 * 1024;
export const AVATAR_TYPES = ["image/webp", "image/jpeg", "image/png"] as const;
export type AvatarType = (typeof AVATAR_TYPES)[number];

/** Tipo real da imagem pelos primeiros bytes (não confia no nome nem no tipo enviado). */
export function sniffImageType(b: Uint8Array): AvatarType | null {
  if (b.length >= 12 && b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 &&
      b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50)
    return "image/webp";
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  if (b.length >= 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47 &&
      b[4] === 0x0d && b[5] === 0x0a && b[6] === 0x1a && b[7] === 0x0a)
    return "image/png";
  return null;
}

export const extOf: Record<AvatarType, string> = {
  "image/webp": "webp",
  "image/jpeg": "jpg",
  "image/png": "png",
};

/** Servidores de imagem da Steam aceitos como foto de perfil. */
const STEAM_AVATAR_HOSTS = new Set([
  "avatars.steamstatic.com",
  "avatars.akamai.steamstatic.com",
  "avatars.fastly.steamstatic.com",
  "avatars.cloudflare.steamstatic.com",
  "steamcdn-a.akamaihd.net",
]);

export function isSteamAvatarUrl(raw: string): boolean {
  try {
    const u = new URL(raw);
    return u.protocol === "https:" && STEAM_AVATAR_HOSTS.has(u.hostname) && !u.username && !u.password;
  } catch {
    return false;
  }
}

/** Steam às vezes devolve http:// no XML; os mesmos servidores aceitam https. */
function steamHttps(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const url = raw.trim().replace(/^http:\/\//, "https://");
  return isSteamAvatarUrl(url) ? url : null;
}

/** A Steam usa esta imagem (o "?" azul) para quem nunca escolheu foto. */
const STEAM_DEFAULT_AVATAR = "fef49e7fa7e1997310d705b2a6158ff8dc1cdfeb";

function realSteamAvatar(url: string | null): string | null {
  return url && !url.includes(STEAM_DEFAULT_AVATAR) ? url : null;
}

/** Resposta de ISteamUser/GetPlayerSummaries/v2 (com STEAM_API_KEY). */
export function parseSteamSummaries(json: unknown): string | null {
  const players = (json as { response?: { players?: unknown } } | null)?.response?.players;
  if (!Array.isArray(players) || !players[0] || typeof players[0] !== "object") return null;
  const p = players[0] as Record<string, unknown>;
  const raw = typeof p.avatarfull === "string" ? p.avatarfull : null;
  return realSteamAvatar(steamHttps(raw));
}

/** XML público de steamcommunity.com/profiles/<id>?xml=1 (sem chave). */
export function parseSteamProfileXml(xml: string): string | null {
  const m = /<avatarFull>\s*(?:<!\[CDATA\[)?\s*([^<\]\s]+)\s*(?:\]\]>)?\s*<\/avatarFull>/i.exec(xml);
  return realSteamAvatar(steamHttps(m?.[1]));
}

/** Prefixo da URL pública dos arquivos do bucket de fotos. */
export function avatarPublicPrefix(supabaseUrl: string): string {
  return `${supabaseUrl.replace(/\/+$/, "")}/storage/v1/object/public/${AVATAR_BUCKET}/`;
}

/** Caminho no bucket, se a URL for uma foto enviada para o nosso Storage. */
export function ownAvatarPath(url: string | null, supabaseUrl: string | undefined): string | null {
  if (!url || !supabaseUrl) return null;
  const prefix = avatarPublicPrefix(supabaseUrl);
  if (!url.startsWith(prefix)) return null;
  const path = url.slice(prefix.length).split("?")[0];
  return /^[0-9a-f-]{36}\/[0-9a-f]{32}\.(webp|jpg|png)$/.test(path) ? path : null;
}
