import { beforeEach, describe, expect, it } from "vitest";
import { createTestDb } from "@/test/pglite";
import type { AnyDb } from "./lobby-db";
import {
  clearLoginFailures,
  clientIp,
  loginAllowed,
  MAX_PER_EMAIL,
  MAX_PER_IP,
  recordLoginFailure,
} from "./login-limit";

let db: AnyDb;
let exec: (sql: string) => Promise<unknown>;

beforeEach(async () => {
  const t = await createTestDb();
  db = t.db as unknown as AnyDb;
  exec = (q) => t.client.exec(q);
});

async function fail(times: number, email: string, ip: string | null) {
  for (let i = 0; i < times; i++) await recordLoginFailure(db, { email, ip });
}

describe("limite de login", () => {
  it("deixa tentar até o limite por e-mail e trava depois", async () => {
    const who = { email: "gui@exemplo.com", ip: "1.1.1.1" };
    await fail(MAX_PER_EMAIL - 1, who.email, who.ip);
    expect(await loginAllowed(db, who)).toBe(true);
    await fail(1, who.email, who.ip);
    expect(await loginAllowed(db, who)).toBe(false);
    // Mesmo vindo de outro IP, a conta continua protegida.
    expect(await loginAllowed(db, { ...who, ip: "2.2.2.2" })).toBe(false);
  });

  it("e-mail é comparado sem diferenciar maiúsculas", async () => {
    await fail(MAX_PER_EMAIL, "Gui@Exemplo.com", null);
    expect(await loginAllowed(db, { email: "gui@exemplo.com", ip: null })).toBe(false);
  });

  it("trava o IP que testa muitos e-mails, sem travar os outros", async () => {
    for (let i = 0; i < MAX_PER_IP; i++) await fail(1, `x${i}@exemplo.com`, "9.9.9.9");
    expect(await loginAllowed(db, { email: "novo@exemplo.com", ip: "9.9.9.9" })).toBe(false);
    expect(await loginAllowed(db, { email: "novo@exemplo.com", ip: "8.8.8.8" })).toBe(true);
  });

  it("login certo zera as falhas do e-mail", async () => {
    const who = { email: "a@exemplo.com", ip: "1.1.1.1" };
    await fail(MAX_PER_EMAIL, who.email, who.ip);
    await clearLoginFailures(db, who.email);
    expect(await loginAllowed(db, who)).toBe(true);
  });

  it("falhas antigas (fora da janela) não contam", async () => {
    const who = { email: "b@exemplo.com", ip: null };
    await fail(MAX_PER_EMAIL, who.email, null);
    await exec(`update login_attempts set created_at = now() - interval '16 minutes'`);
    expect(await loginAllowed(db, who)).toBe(true);
  });

  it("não guarda e-mail nem IP em texto puro", async () => {
    await fail(1, "segredo@exemplo.com", "203.0.113.7");
    const rows = await db.execute(`select key_hash from login_attempts` as never);
    const text = JSON.stringify(rows);
    expect(text).not.toContain("segredo");
    expect(text).not.toContain("203.0.113.7");
  });
});

describe("clientIp", () => {
  it("usa x-real-ip, depois o primeiro do x-forwarded-for", () => {
    expect(clientIp(new Headers({ "x-real-ip": "1.2.3.4" }))).toBe("1.2.3.4");
    expect(clientIp(new Headers({ "x-forwarded-for": "5.6.7.8, 10.0.0.1" }))).toBe("5.6.7.8");
    expect(clientIp(new Headers())).toBeNull();
  });
});
