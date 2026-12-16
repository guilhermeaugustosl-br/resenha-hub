/**
 * Cliente mínimo do protocolo RCON da Source (TCP). Usado só para mandar
 * `matchzy_loadmatch_url` ao servidor. A senha nunca vai para o navegador.
 * https://developer.valvesoftware.com/wiki/Source_RCON_Protocol
 */
import { Socket } from "node:net";

const AUTH = 3;
const EXEC = 2;
const AUTH_RESPONSE = 2;

export function encodePacket(id: number, type: number, body: string): Buffer {
  const payload = Buffer.from(body, "utf8");
  const buf = Buffer.alloc(14 + payload.length);
  buf.writeInt32LE(10 + payload.length, 0);
  buf.writeInt32LE(id, 4);
  buf.writeInt32LE(type, 8);
  payload.copy(buf, 12);
  // Dois bytes nulos finais (fim do corpo e fim do pacote) já vêm zerados.
  return buf;
}

export type Packet = { id: number; type: number; body: string };

/** Lê os pacotes completos de um buffer; devolve o que sobrou. */
export function decodePackets(buf: Buffer): {
  packets: Packet[];
  rest: Buffer;
} {
  const packets: Packet[] = [];
  let offset = 0;
  while (buf.length - offset >= 4) {
    const size = buf.readInt32LE(offset);
    if (size < 10 || size > 4096 * 4) throw new Error("Pacote RCON inválido");
    if (buf.length - offset - 4 < size) break;
    const id = buf.readInt32LE(offset + 4);
    const type = buf.readInt32LE(offset + 8);
    const body = buf.toString("utf8", offset + 12, offset + 4 + size - 2);
    packets.push({ id, type, body });
    offset += 4 + size;
  }
  return { packets, rest: buf.subarray(offset) };
}

export const REFUSED_MESSAGE =
  "Senha RCON recusada pelo servidor. Ou a senha do site está diferente da do painel, ou o servidor bloqueou o IP do site depois de tentativas erradas (com sv_rcon_banpenalty 0 o bloqueio só sai reiniciando o servidor)";

/** Autentica e roda um comando. Rejeita em senha errada, conexão recusada ou tempo esgotado. */
export async function rconExec(
  host: string,
  port: number,
  password: string,
  command: string,
  timeoutMs = 6000,
): Promise<string> {
  const [out] = await rconExecMany(host, port, password, [command], timeoutMs);
  return out ?? "";
}

/**
 * Autentica UMA vez e roda vários comandos em sequência na mesma conexão.
 * Importante: cada conexão com senha errada conta como falha no servidor, e o
 * CS2 bane o IP (sv_rcon_maxfailures/minfailures). Por isso nada de abrir uma
 * conexão por comando, e nada de tentar de novo depois de uma recusa.
 */
export function rconExecMany(
  host: string,
  port: number,
  password: string,
  commands: string[],
  timeoutMs = 6000,
): Promise<string[]> {
  return new Promise((resolve, reject) => {
    const socket = new Socket();
    let buf: Buffer = Buffer.alloc(0);
    let authed = false;
    let finished = false;
    const outputs: string[] = [];
    let current = -1;
    let settleTimer: ReturnType<typeof setTimeout> | undefined;
    const done = (err: Error | null) => {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      clearTimeout(settleTimer);
      socket.destroy();
      if (err) reject(err);
      else resolve(outputs);
    };
    const next = () => {
      current += 1;
      if (current >= commands.length) return done(null);
      outputs.push("");
      // Sem resposta nenhuma em 1,5 s: segue para o próximo comando.
      clearTimeout(settleTimer);
      settleTimer = setTimeout(next, 1500);
      socket.write(encodePacket(100 + current, EXEC, commands[current]));
    };
    const timer = setTimeout(
      () =>
        authed
          ? done(null)
          : done(new Error("Tempo esgotado falando com o servidor")),
      timeoutMs + commands.length * 1500,
    );

    socket.on("error", (e) =>
      done(new Error(`Não conectou no RCON: ${e.message}`)),
    );
    socket.on("close", () =>
      authed ? done(null) : done(new Error(REFUSED_MESSAGE)),
    );
    socket.on("data", (chunk) => {
      buf = Buffer.concat([buf, chunk]);
      let decoded;
      try {
        decoded = decodePackets(buf);
      } catch (e) {
        return done(e as Error);
      }
      buf = decoded.rest;
      for (const p of decoded.packets) {
        if (!authed && p.type === AUTH_RESPONSE) {
          if (p.id === -1) return done(new Error(REFUSED_MESSAGE));
          authed = true;
          next();
          continue;
        }
        if (authed && p.id === 100 + current) {
          outputs[current] += p.body;
          // A resposta pode vir em partes: espera um pouco por mais.
          clearTimeout(settleTimer);
          settleTimer = setTimeout(next, 400);
        }
      }
    });
    socket.connect(port, host, () =>
      socket.write(encodePacket(1, AUTH, password)),
    );
  });
}
