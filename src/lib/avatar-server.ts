import "server-only";
import { randomBytes } from "node:crypto";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import {
  AVATAR_BUCKET,
  AVATAR_TYPES,
  MAX_AVATAR_BYTES,
  type AvatarType,
  extOf,
  ownAvatarPath,
  parseSteamProfileXml,
  parseSteamSummaries,
} from "./avatar";

const TIMEOUT_MS = 5000;
const STEAM64 = /^7656119[0-9]{10}$/;

/**
 * Foto pública do perfil Steam. Com STEAM_API_KEY usa a Web API oficial;
 * sem chave, lê o XML público do perfil. Perfil privado ou sem foto: null.
 */
export async function fetchSteamAvatar(steamId64: string): Promise<string | null> {
  if (!STEAM64.test(steamId64)) return null;
  const key = process.env.STEAM_API_KEY;
  try {
    if (key) {
      const url = new URL("https://api.steampowered.com/ISteamUser/GetPlayerSummaries/v2/");
      url.searchParams.set("key", key);
      url.searchParams.set("steamids", steamId64);
      const res = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(TIMEOUT_MS) });
      if (res.ok) {
        const found = parseSteamSummaries(await res.json());
        if (found) return found;
      }
    }
    const res = await fetch(`https://steamcommunity.com/profiles/${steamId64}?xml=1`, {
      cache: "no-store",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!res.ok) return null;
    return parseSteamProfileXml((await res.text()).slice(0, 200_000));
  } catch {
    return null;
  }
}

let bucketReady = false;

/** Cria o bucket público de fotos na primeira vez (com limite de tamanho e tipo). */
async function ensureBucket(admin: ReturnType<typeof createSupabaseAdminClient>) {
  if (bucketReady) return;
  const { data } = await admin.storage.getBucket(AVATAR_BUCKET);
  if (!data) {
    const { error } = await admin.storage.createBucket(AVATAR_BUCKET, {
      public: true,
      fileSizeLimit: MAX_AVATAR_BYTES,
      allowedMimeTypes: [...AVATAR_TYPES],
    });
    if (error && !/already exists/i.test(error.message)) throw error;
  }
  bucketReady = true;
}

/** Sobe a foto (já conferida) e devolve a URL pública. */
export async function storeAvatar(playerId: string, bytes: Uint8Array, type: AvatarType): Promise<string> {
  const admin = createSupabaseAdminClient();
  await ensureBucket(admin);
  // Nome aleatório: troca de foto vira URL nova (sem cache velho) e não dá para adivinhar.
  const path = `${playerId}/${randomBytes(16).toString("hex")}.${extOf[type]}`;
  const { error } = await admin.storage.from(AVATAR_BUCKET).upload(path, bytes, {
    contentType: type,
    cacheControl: "31536000",
    upsert: false,
  });
  if (error) throw error;
  return admin.storage.from(AVATAR_BUCKET).getPublicUrl(path).data.publicUrl;
}

/** Apaga do Storage a foto antiga, se ela era um upload nosso. Melhor esforço. */
export async function deleteOwnAvatar(url: string | null): Promise<void> {
  const path = ownAvatarPath(url, process.env.NEXT_PUBLIC_SUPABASE_URL);
  if (!path) return;
  try {
    await createSupabaseAdminClient().storage.from(AVATAR_BUCKET).remove([path]);
  } catch {
    // Arquivo órfão não quebra nada.
  }
}
