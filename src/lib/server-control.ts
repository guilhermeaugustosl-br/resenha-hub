import "server-only";
import { eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { decryptSecret } from "./crypto";
import { rconExecMany } from "./rcon";
import { parseGet5Status } from "./server-state";

/** Credenciais de RCON do servidor (só no servidor, nunca vai para a tela). */
export type Srv = { host: string; port: number; password: string };

export async function serverOf(serverId: string | null): Promise<Srv | null> {
  if (!serverId) return null;
  const [srv] = await getDb()
    .select()
    .from(schema.gameServers)
    .where(eq(schema.gameServers.id, serverId))
    .limit(1);
  if (!srv?.rconPasswordEnc) return null;
  return { host: srv.host, port: srv.port, password: decryptSecret(srv.rconPasswordEnc).trim() };
}


/**
 * Lobby cancelado depois da liberação: tira a partida do MatchZy, senão o
 * servidor continua com ela montada e barra a próxima (causa do "expulso").
 * Só encerra se o servidor estiver mesmo com ESTA partida.
 */
export async function endOnServer(serverId: string | null, serverMatchId: number): Promise<string> {
  const srv = await serverOf(serverId).catch(() => null);
  if (!srv) return "sem RCON";
  try {
    const [status] = await rconExecMany(srv.host, srv.port, srv.password, ["get5_status"]);
    const g = parseGet5Status(status ?? "");
    if (g && g.matchId !== serverMatchId) return "servidor com outra partida; nada feito";
    await rconExecMany(srv.host, srv.port, srv.password, ["css_endmatch"]);
    return "partida encerrada no servidor";
  } catch (e) {
    return `falha: ${(e as Error).message}`;
  }
}

/**
 * Endereço para entrar no servidor (com a senha de entrada, se houver). Só
 * para quem está na partida ou a gerencia: a página decide antes de chamar.
 */
export async function connectInfo(serverId: string | null) {
  if (!serverId) return null;
  const [srv] = await getDb()
    .select()
    .from(schema.gameServers)
    .where(eq(schema.gameServers.id, serverId))
    .limit(1);
  if (!srv) return null;
  let pass = "";
  try {
    pass = srv.passwordEnc ? decryptSecret(srv.passwordEnc) : "";
  } catch {
    pass = "";
  }
  const address = `${srv.host}:${srv.port}`;
  return {
    name: srv.name,
    address,
    command: `connect ${address}${pass ? `; password ${pass}` : ""}`,
    // Abre o CS2 pela Steam já conectando (igual GC/Faceit).
    steamUrl: `steam://connect/${address}${pass ? `/${encodeURIComponent(pass)}` : ""}`,
  };
}
