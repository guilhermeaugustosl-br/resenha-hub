/**
 * Fluxos críticos pelas ações do servidor, com banco PGlite real e Next/Supabase
 * dublados: convite (cadastro), login exigido, papéis e ações de admin.
 */
import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as schema from "@/db/schema";
import type { AnyDb } from "@/lib/lobby-db";
import { createTestDb } from "@/test/pglite";
import { fakeAuth, redirectOf } from "@/test/server-mocks";

const h = vi.hoisted(() => ({
  db: null as unknown,
  client: null as unknown,
  auth: null as unknown as ReturnType<typeof import("@/test/server-mocks").fakeAuth>,
}));

vi.mock("server-only", () => ({}));
vi.mock("@/db", async () => ({
  getDb: () => h.db,
  schema: await import("@/db/schema"),
}));
vi.mock("next/navigation", async () => ({
  redirect: (await import("@/test/server-mocks")).redirect,
  notFound: () => {
    throw new Error("NOT_FOUND");
  },
}));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("next/headers", () => ({
  headers: async () => new Headers({ host: "resenha.test", "x-forwarded-proto": "https" }),
}));
vi.mock("next/server", () => ({ after: () => {} }));
vi.mock("@/lib/supabase/server", () => ({
  createSupabaseServerClient: async () => h.auth.server,
}));
vi.mock("@/lib/supabase/admin", () => ({
  createSupabaseAdminClient: () => h.auth.admin,
}));

const { redeemInvite, login } = await import("./auth");
const { createInvite, revokeInvite } = await import("./invites");
const { setPlayerRole, purgeTestData } = await import("./admin");
const { cancelLobby, kickFromLobby, createLobby, makeTeams, saveMapScore } = await import("./lobbies");
const { checkInFor, extendCheckin, reportAbandon } = await import("./discipline");
const { loadOnServer } = await import("./matchzy");
const { correctMatchResult, voidMatchResult } = await import("./corrections");
const { createServer } = await import("./servers");
const { requirePlayer } = await import("@/lib/auth");
const { hashInviteCode, newInviteCode } = await import("@/lib/crypto");

let db: AnyDb;

beforeEach(async () => {
  const t = await createTestDb();
  db = t.db as unknown as AnyDb;
  h.db = db;
  h.client = t.client;
  h.auth = fakeAuth(() => t.client);
}, 30_000);

const form = (data: Record<string, string>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(data)) f.set(k, v);
  return f;
};

async function invite(opts: {
  role?: "member" | "organizer" | "admin";
  expiresInMs?: number;
  revoked?: boolean;
  used?: boolean;
} = {}) {
  const { code, hash } = newInviteCode();
  await db.insert(schema.invites).values({
    codeHash: hash,
    role: opts.role ?? "member",
    expiresAt: new Date(Date.now() + (opts.expiresInMs ?? 86_400_000)),
    revokedAt: opts.revoked ? new Date() : null,
    usedAt: opts.used ? new Date() : null,
  });
  return code;
}

const signup = (nickname: string, email: string, password = "senha-forte-123") =>
  form({ nickname, email, password, confirm: password });

/** Cria uma conta de login + jogador e deixa logado. */
async function loggedAs(
  role: "member" | "organizer" | "admin",
  nickname: string = role,
  status: "active" | "suspended" = "active",
) {
  const { data } = await h.auth.admin.auth.admin.createUser({
    email: `${nickname}@exemplo.com`,
    password: "senha-forte-123",
  });
  const [p] = await db
    .insert(schema.players)
    .values({ userId: data.user!.id, nickname, role, status })
    .returning();
  h.auth.state.currentUser = data.user!.id;
  return p;
}

describe("cadastro por convite", () => {
  it("convite válido cria o jogador com o papel do convite e é consumido", async () => {
    const code = await invite({ role: "organizer" });
    const to = await redirectOf(
      redeemInvite(code, {}, signup("Sadzera", "Gui@Exemplo.com")),
    );
    expect(to).toBe("/bem-vindo");
    const [p] = await db.select().from(schema.players);
    expect(p).toMatchObject({ nickname: "Sadzera", role: "organizer", status: "active" });
    const [i] = await db.select().from(schema.invites);
    expect(i.usedBy).toBe(p.id);
    expect(i.usedAt).not.toBeNull();
    // E-mail normalizado e já logado.
    expect(h.auth.users.has("gui@exemplo.com")).toBe(true);
    expect(h.auth.state.currentUser).toBe(p.userId);
    const log = await db.select().from(schema.auditLog);
    expect(log.map((l) => l.action)).toContain("invite.redeemed");
  });

  it("o mesmo link não serve duas vezes", async () => {
    const code = await invite();
    await redirectOf(redeemInvite(code, {}, signup("primeiro", "a@exemplo.com")));
    const r = await redeemInvite(code, {}, signup("segundo", "b@exemplo.com"));
    expect(r.error).toMatch(/não vale mais/);
    expect(h.auth.users.has("b@exemplo.com")).toBe(false);
  });

  it.each([
    ["vencido", { expiresInMs: -1000 }],
    ["revogado", { revoked: true }],
    ["já usado", { used: true }],
  ])("convite %s é recusado sem criar conta", async (_n, opts) => {
    const code = await invite(opts);
    const r = await redeemInvite(code, {}, signup("alguem", "x@exemplo.com"));
    expect(r.error).toMatch(/não vale mais/);
    expect(h.auth.users.size).toBe(0);
    expect(await db.select().from(schema.players)).toHaveLength(0);
  });

  it("código inventado é recusado", async () => {
    await invite();
    const r = await redeemInvite("codigo-inventado", {}, signup("alguem", "x@exemplo.com"));
    expect(r.error).toMatch(/não vale mais/);
  });

  it("nick repetido (sem diferenciar maiúsculas) é recusado antes de criar a conta", async () => {
    await redirectOf(redeemInvite(await invite(), {}, signup("Sadzera", "a@exemplo.com")));
    const r = await redeemInvite(await invite(), {}, signup("SADZERA", "b@exemplo.com"));
    expect(r.fields?.nickname).toMatch(/em uso/);
    expect(h.auth.users.has("b@exemplo.com")).toBe(false);
  });

  it("se o convite for usado por outra pessoa no meio do cadastro, a conta criada é desfeita", async () => {
    const code = await invite();
    h.auth.state.afterCreate = async () => {
      await db
        .update(schema.invites)
        .set({ usedAt: new Date() })
        .where(eq(schema.invites.codeHash, hashInviteCode(code)));
    };
    const r = await redeemInvite(code, {}, signup("atrasado", "c@exemplo.com"));
    expect(r.error).toMatch(/acabou de ser usado/);
    expect(h.auth.users.size).toBe(0);
    expect(await db.select().from(schema.players)).toHaveLength(0);
  });

  it("senha curta e confirmação diferente voltam como erro de campo", async () => {
    const code = await invite();
    const r = await redeemInvite(
      code,
      {},
      form({ nickname: "ok", email: "a@exemplo.com", password: "curta", confirm: "outra" }),
    );
    expect(r.fields?.password).toBeTruthy();
    expect(h.auth.users.size).toBe(0);
  });
});

describe("login", () => {
  it("mensagem igual para e-mail que não existe e senha errada", async () => {
    await loggedAs("member", "jog");
    h.auth.state.currentUser = null;
    const a = await login({}, form({ email: "jog@exemplo.com", password: "errada" }));
    const b = await login({}, form({ email: "ninguem@exemplo.com", password: "errada" }));
    expect(a.error).toBe(b.error);
  });

  it("senha certa entra e vai para o início", async () => {
    await loggedAs("member", "jog");
    h.auth.state.currentUser = null;
    const to = await redirectOf(
      login({}, form({ email: "jog@exemplo.com", password: "senha-forte-123" })),
    );
    expect(to).toBe("/");
  });
});

describe("papéis", () => {
  it("sem login vai para /login", async () => {
    expect(await redirectOf(requirePlayer())).toBe("/login");
  });

  it("conta sem perfil de jogador (criada fora do convite) não entra", async () => {
    await h.auth.admin.auth.admin.createUser({ email: "solto@exemplo.com", password: "x" });
    h.auth.state.currentUser = h.auth.users.get("solto@exemplo.com")!.id;
    expect(await redirectOf(requirePlayer())).toBe("/login");
  });

  it("jogador suspenso não entra", async () => {
    await loggedAs("admin", "suspenso", "suspended");
    expect(await redirectOf(requirePlayer())).toBe("/login");
  });

  it("hierarquia admin > organizador > jogador", async () => {
    await loggedAs("member", "membro");
    expect(await redirectOf(requirePlayer("organizer"))).toBe("/?erro=permissao");
    await loggedAs("organizer", "org");
    expect(await redirectOf(requirePlayer("organizer"))).toBeNull();
    expect(await redirectOf(requirePlayer("admin"))).toBe("/?erro=permissao");
  });
});

describe("ações de admin barram quem não é admin", () => {
  it("organizador não cria convite, não muda papel, não cadastra servidor nem apaga testes", async () => {
    const alvo = await loggedAs("member", "alvo");
    await loggedAs("organizer", "org");
    expect(await redirectOf(createInvite({}, form({ role: "admin", days: "7" })))).toBe(
      "/?erro=permissao",
    );
    expect(
      await redirectOf(setPlayerRole(form({ playerId: alvo.id, role: "organizer" }))),
    ).toBe("/?erro=permissao");
    expect(
      await redirectOf(
        createServer({}, form({ name: "x", host: "1.2.3.4", port: "27015", password: "" })),
      ),
    ).toBe("/?erro=permissao");
    expect(await redirectOf(purgeTestData())).toBe("/?erro=permissao");
    const anyMatch = { matchId: "00000000-0000-0000-0000-000000000000", reason: "teste", confirm: "on" };
    expect(await redirectOf(correctMatchResult({}, form(anyMatch)))).toBe("/?erro=permissao");
    expect(await redirectOf(voidMatchResult({}, form(anyMatch)))).toBe("/?erro=permissao");
    expect(await db.select().from(schema.invites)).toHaveLength(0);
    expect(await db.select().from(schema.gameServers)).toHaveLength(0);
    const [p] = await db.select().from(schema.players).where(eq(schema.players.id, alvo.id));
    expect(p.role).toBe("member");
  });

  it("admin cria convite: o link leva o código, o banco guarda só o hash", async () => {
    await loggedAs("admin");
    const r = await createInvite({}, form({ role: "member", days: "7" }));
    const code = r.link!.split("/convite/")[1];
    expect(r.link).toBe(`https://resenha.test/convite/${code}`);
    const [i] = await db.select().from(schema.invites);
    expect(i.codeHash).toBe(hashInviteCode(code));
    expect(JSON.stringify(i)).not.toContain(code);
  });

  it("convite revogado não serve mais", async () => {
    await loggedAs("admin");
    const r = await createInvite({}, form({ role: "member", days: "7" }));
    const code = r.link!.split("/convite/")[1];
    const [i] = await db.select().from(schema.invites);
    await revokeInvite(form({ id: i.id }));
    h.auth.state.currentUser = null;
    const res = await redeemInvite(code, {}, signup("novo", "n@exemplo.com"));
    expect(res.error).toMatch(/não vale mais/);
  });

  it("admin não muda o próprio papel nem o de outro admin", async () => {
    const outro = await loggedAs("admin", "outroadmin");
    const eu = await loggedAs("admin", "eu");
    await setPlayerRole(form({ playerId: eu.id, role: "member" }));
    await setPlayerRole(form({ playerId: outro.id, role: "member" }));
    const roles = await db.select({ n: schema.players.nickname, r: schema.players.role }).from(schema.players);
    expect(roles.every((x) => x.r === "admin")).toBe(true);
  });
});

describe("lobbies: só organizador gerencia", () => {
  it("jogador comum não cria lobby, não expulsa e não manda partida ao servidor", async () => {
    const org = await loggedAs("organizer", "org");
    const [l] = await db
      .insert(schema.lobbies)
      .values({ createdBy: org.id, format: "bo1" })
      .returning();
    await loggedAs("member", "membro");
    expect(await redirectOf(createLobby({}, form({ format: "bo1", scheduledAt: "", serverId: "" })))).toBe(
      "/?erro=permissao",
    );
    expect(
      await redirectOf(kickFromLobby(form({ id: l.id, playerId: org.id }))),
    ).toBe("/?erro=permissao");
    expect(await redirectOf(loadOnServer({}, form({ id: l.id })))).toBe("/?erro=permissao");
    expect(await redirectOf(cancelLobby(form({ id: l.id })))).toBe("/?erro=permissao");
    expect(await db.select().from(schema.lobbies)).toHaveLength(1);
  });

  it("organizador não cancela lobby de outro organizador; admin cancela", async () => {
    const dono = await loggedAs("organizer", "dono");
    const [l] = await db
      .insert(schema.lobbies)
      .values({ createdBy: dono.id, format: "bo1" })
      .returning();
    await loggedAs("organizer", "outro");
    await cancelLobby(form({ id: l.id }));
    const status = async () =>
      (await db.select().from(schema.lobbies).where(eq(schema.lobbies.id, l.id)))[0].status;
    expect(await status()).toBe("open");
    await loggedAs("admin", "chefe");
    await cancelLobby(form({ id: l.id }));
    expect(await status()).toBe("cancelled");
  });

  it("organizador não gerencia lobby de outro organizador; o dono e o admin gerenciam", async () => {
    const dono = await loggedAs("organizer", "dono");
    const jog = await loggedAs("member", "jog");
    const [l] = await db
      .insert(schema.lobbies)
      .values({ createdBy: dono.id, format: "bo1" })
      .returning();
    await db.insert(schema.lobbyPlayers).values({ lobbyId: l.id, playerId: jog.id });
    const roster = async () =>
      db.select().from(schema.lobbyPlayers).where(eq(schema.lobbyPlayers.lobbyId, l.id));

    await loggedAs("organizer", "outro");
    await kickFromLobby(form({ id: l.id, playerId: jog.id }));
    await checkInFor(form({ id: l.id, playerId: jog.id }));
    await extendCheckin(form({ id: l.id }));
    await reportAbandon(form({ id: l.id, playerId: jog.id }));
    await makeTeams(form({ id: l.id }));
    await saveMapScore(form({ id: l.id, order: "1", scoreA: "13", scoreB: "5" }));
    const r = await loadOnServer({}, form({ id: l.id }));
    expect(r.error).toMatch(/Só o organizador que criou/);
    const [row] = await roster();
    expect(row.checkedInAt).toBeNull();
    expect(await db.select().from(schema.penalties)).toHaveLength(0);
    expect(await db.select().from(schema.auditLog)).toHaveLength(0);

    expect(await roster()).toHaveLength(1);

    h.auth.state.currentUser = dono.userId;
    await kickFromLobby(form({ id: l.id, playerId: jog.id }));
    expect(await roster()).toHaveLength(0);

    await loggedAs("admin", "chefe");
    await cancelLobby(form({ id: l.id }));
    const [after] = await db.select().from(schema.lobbies).where(eq(schema.lobbies.id, l.id));
    expect(after.status).toBe("cancelled");
  });
});
