import { createServer, type Server } from "node:net";
import { afterEach, describe, expect, it } from "vitest";
import { decodePackets, encodePacket, rconExec } from "./rcon";

let server: Server | null = null;
afterEach(() => server?.close());

/** Servidor RCON falso: senha "certa", responde o comando ecoado. */
function fakeServer(): Promise<number> {
  return new Promise((resolve) => {
    server = createServer((sock) => {
      let buf: Buffer = Buffer.alloc(0);
      sock.on("data", (c) => {
        buf = Buffer.concat([buf, c]);
        const { packets, rest } = decodePackets(buf);
        buf = rest;
        for (const p of packets) {
          if (p.type === 3) {
            sock.write(encodePacket(p.id, 0, ""));
            sock.write(encodePacket(p.body === "certa" ? p.id : -1, 2, ""));
          } else if (p.type === 2) {
            sock.write(encodePacket(p.id, 0, `ok: ${p.body}`));
          }
        }
      });
    }).listen(0, "127.0.0.1", () =>
      resolve((server!.address() as { port: number }).port),
    );
  });
}

describe("rcon", () => {
  it("codifica e decodifica pacotes", () => {
    const b = Buffer.concat([
      encodePacket(7, 2, "status"),
      encodePacket(8, 0, "x"),
    ]);
    const { packets, rest } = decodePackets(b);
    expect(packets).toEqual([
      { id: 7, type: 2, body: "status" },
      { id: 8, type: 0, body: "x" },
    ]);
    expect(rest.length).toBe(0);
    expect(decodePackets(b.subarray(0, 10)).packets).toHaveLength(0);
  });

  it("autentica e roda o comando", async () => {
    const port = await fakeServer();
    expect(
      await rconExec("127.0.0.1", port, "certa", "matchzy_loadmatch_url x"),
    ).toBe("ok: matchzy_loadmatch_url x");
  });

  it("senha errada é recusada", async () => {
    const port = await fakeServer();
    await expect(
      rconExec("127.0.0.1", port, "errada", "status"),
    ).rejects.toThrow(/recusada/);
  });
});
