/**
 * Fluxos críticos pelas ações do servidor, com banco PGlite real e Next/Supabase
 * dublados: convite (cadastro), login exigido, papéis e ações de admin.
 */
import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as schema from "@/db/schema";
import type { AnyDb } from "@/lib/lobby-db";
import { DEFAULT_RATING, levelToRating } from "@/lib/levels";
import { createTestDb } from "@/test/pglite";
import { fakeAuth, redirectOf } from "@/test/server-mocks";

const h = vi.hoisted(() => ({
  db: null as unknown,
  client: null as unknown,
  auth: null as unknown as ReturnType<typeof import("@/test/server-mocks").fakeAuth>,
  cookies: new Map<string, string>(),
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
  cookies: async () => ({
    get: (name: string) => (h.cookies.has(name) ? { name, value: h.cookies.get(name) } : undefined),
    set: (name: string, value: string) => void h.cookies.set(name, value),
    getAll: () => [...h.cookies].map(([name, value]) => ({ name, value })),
  }),
}));
vi.mock("next/server", () => ({ after: () => {} }));
vi.mock("@/lib/supabase/server", () => ({
  createSupabaseServerClient: async () => h.auth.server,
}));
vi.mock("@/lib/supabase/admin", () => ({
  createSupabaseAdminClient: () => h.auth.admin,
}));

const { redeemInvite, login, resendConfirmation } = await import("./auth");
const { requestPasswordReset } = await import("./password");
const { createInvite, revokeInvite, confirmEmailManually } = await import("./invites");
const { setPlayerRole, purgeTestData, updatePlayer, deletePlayer } = await import("./admin");
const { cancelLobby, kickFromLobby, createLobby, makeTeams, saveMapScore } = await import("./lobbies");
const { checkInAll, checkInFor, extendCheckin, reportAbandon } = await import("./discipline");
const { releaseMatch, resendToServer } = await import("./matchzy");
const { correctMatchResult, voidMatchResult } = await import("./corrections");
const { createServer } = await import("./servers");
const { updateProfile, deleteMyAccount } = await import("./profile");
const { copyAgendaToTomorrow, saveAgendaVotes } = await import("./agenda");
const { requirePlayer } = await import("@/lib/auth");
const { hashInviteCode, newInviteCode } = await import("@/lib/crypto");

let db: AnyDb;

beforeEach(async () => {
  const t = await createTestDb();
  db = t.db as unknown as AnyDb;
  h.db = db;
  h.client = t.client;
  h.auth = fakeAuth(() => t.client);
  h.cookies.clear();
  vi.unstubAllEnvs();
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
  role: "member" | "organizer" | "admin" | "superadmin",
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
    // Nasce no nível 1, como a galera (RH-BL-4), e não no padrão do OpenSkill.
    expect([p.ratingMu, p.ratingSigma]).toEqual([DEFAULT_RATING.mu, DEFAULT_RATING.sigma]);
    expect(DEFAULT_RATING).toEqual(levelToRating(1));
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
      await redirectOf(setPlayerRole({}, form({ playerId: alvo.id, role: "organizer" }))),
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
    await setPlayerRole({}, form({ playerId: eu.id, role: "member" }));
    await setPlayerRole({}, form({ playerId: outro.id, role: "member" }));
    const roles = await db.select({ n: schema.players.nickname, r: schema.players.role }).from(schema.players);
    expect(roles.every((x) => x.r === "admin")).toBe(true);
  });
});

describe("gerenciamento interno: hierarquia admin x superadmin", () => {
  const roleOf = async (id: string) =>
    (await db.select().from(schema.players).where(eq(schema.players.id, id)))[0];

  it("admin alterna jogador ⇄ organizador, mas não promove a admin nem convida admin", async () => {
    const alvo = await loggedAs("member", "alvo");
    await loggedAs("admin", "adm");
    expect((await setPlayerRole({}, form({ playerId: alvo.id, role: "organizer" }))).ok).toBeTruthy();
    expect((await roleOf(alvo.id)).role).toBe("organizer");
    const r = await setPlayerRole({}, form({ playerId: alvo.id, role: "admin" }));
    expect(r.error).toMatch(/permissão/);
    expect((await roleOf(alvo.id)).role).toBe("organizer");
    expect((await setPlayerRole({}, form({ playerId: alvo.id, role: "superadmin" }))).error).toBeTruthy();
    const inv = await createInvite({}, form({ role: "admin", days: "7" }));
    expect(inv.fields?.role).toBeTruthy();
    expect(await db.select().from(schema.invites)).toHaveLength(0);
  });

  it("superadmin promove organizador a admin e rebaixa admin, mas não cria outro superadmin", async () => {
    const org = await loggedAs("organizer", "org");
    const adm = await loggedAs("admin", "adm");
    await loggedAs("superadmin", "Sadzera");
    expect((await setPlayerRole({}, form({ playerId: org.id, role: "admin" }))).ok).toBeTruthy();
    expect((await roleOf(org.id)).role).toBe("admin");
    expect((await setPlayerRole({}, form({ playerId: adm.id, role: "member" }))).ok).toBeTruthy();
    expect((await roleOf(adm.id)).role).toBe("member");
    expect((await setPlayerRole({}, form({ playerId: org.id, role: "superadmin" }))).error).toBeTruthy();
    expect((await createInvite({}, form({ role: "admin", days: "7" }))).link).toBeTruthy();
    const log = await db.select().from(schema.auditLog);
    expect(log.some((l) => l.action === "player.role_set" && (l.data as { to?: string }).to === "admin")).toBe(true);
  });

  it("admin edita apelido e SteamID64 de jogador; não edita admin nem superadmin", async () => {
    const alvo = await loggedAs("member", "alvo");
    const sup = await loggedAs("superadmin", "chefe");
    const adm2 = await loggedAs("admin", "adm2");
    await loggedAs("admin", "adm");
    const ok = await updatePlayer({}, form({ playerId: alvo.id, nickname: "Alvo_Novo", steamId: "76561198000000001" }));
    expect(ok.ok).toBeTruthy();
    expect(await roleOf(alvo.id)).toMatchObject({ nickname: "Alvo_Novo", steamId64: "76561198000000001" });
    expect((await updatePlayer({}, form({ playerId: adm2.id, nickname: "x2", steamId: "" }))).error).toBeTruthy();
    expect((await updatePlayer({}, form({ playerId: sup.id, nickname: "x3", steamId: "" }))).error).toBeTruthy();
    expect((await updatePlayer({}, form({ playerId: alvo.id, nickname: "adm2", steamId: "" }))).error).toMatch(/outro jogador/);
    const log = await db.select().from(schema.auditLog);
    expect(log.some((l) => l.action === "player.edited")).toBe(true);
  });

  it("excluir: admin exclui jogador (não entra mais), não exclui admin; superadmin exclui admin", async () => {
    const alvo = await loggedAs("member", "alvo");
    const adm2 = await loggedAs("admin", "adm2");
    await loggedAs("admin", "adm");
    expect((await deletePlayer({}, form({ playerId: alvo.id }))).ok).toBeTruthy();
    const gone = await roleOf(alvo.id);
    expect(gone.status).toBe("deleted");
    expect((await deletePlayer({}, form({ playerId: adm2.id }))).error).toBeTruthy();
    await loggedAs("superadmin", "chefe");
    expect((await deletePlayer({}, form({ playerId: adm2.id }))).ok).toBeTruthy();
    expect((await roleOf(adm2.id)).status).toBe("deleted");
    const log = await db.select().from(schema.auditLog);
    expect(log.filter((l) => l.action === "player.deleted")).toHaveLength(2);
  });

  it("organizador não edita nem exclui ninguém", async () => {
    const alvo = await loggedAs("member", "alvo");
    await loggedAs("organizer", "org");
    expect(await redirectOf(updatePlayer({}, form({ playerId: alvo.id, nickname: "x", steamId: "" })))).toBe("/?erro=permissao");
    expect(await redirectOf(deletePlayer({}, form({ playerId: alvo.id })))).toBe("/?erro=permissao");
  });
});

describe("excluir a própria conta", () => {
  const row = async (id: string) => (await db.select().from(schema.players).where(eq(schema.players.id, id)))[0];

  it("apaga o cadastro e o login, desloga e mantém o nick; o convite novo aceita o mesmo e-mail e SteamID", async () => {
    await redirectOf(redeemInvite(await invite(), {}, signup("Velho", "velho@exemplo.com")));
    const [me] = await db.select().from(schema.players).where(eq(schema.players.nickname, "Velho"));
    await updateProfile({}, form({ nickname: "Velho", steamId: "76561198000000001" }));
    await db.insert(schema.availabilityVotes).values({ day: "2026-12-22", hour: 20, playerId: me.id });
    await db.insert(schema.notifications).values({ playerId: me.id, kind: "lobby_open", title: "x" });

    expect(await redirectOf(deleteMyAccount({}, form({})))).toBe("/login?aviso=conta-excluida");
    expect(await row(me.id)).toMatchObject({ nickname: "Velho", status: "deleted", userId: null, steamId64: null, avatarUrl: null });
    expect(await db.select().from(schema.availabilityVotes)).toHaveLength(0);
    expect(await db.select().from(schema.notifications)).toHaveLength(0);
    expect(h.auth.users.has("velho@exemplo.com")).toBe(false);
    expect(h.auth.state.currentUser).toBeNull();
    expect((await db.select().from(schema.auditLog)).some((l) => l.action === "player.self_deleted")).toBe(true);

    expect(await redirectOf(redeemInvite(await invite(), {}, signup("Voltei", "velho@exemplo.com")))).toBe("/bem-vindo");
    expect((await updateProfile({}, form({ nickname: "Voltei", steamId: "76561198000000001" }))).ok).toBeTruthy();
  });

  it("não exclui a conta de outra pessoa, nem superadmin, nem quem está (ou abriu) lobby em andamento", async () => {
    const alvo = await loggedAs("member", "alvo");
    await loggedAs("superadmin", "chefe");
    expect((await deleteMyAccount({}, form({ playerId: alvo.id }))).error).toMatch(/superadmin/);
    expect((await row(alvo.id)).status).toBe("active");

    const org = await loggedAs("organizer", "org");
    const [lobby] = await db.insert(schema.lobbies).values({ createdBy: org.id }).returning();
    expect((await deleteMyAccount({}, form({}))).error).toMatch(/abriu um lobby/);
    const joga = await loggedAs("member", "joga");
    await db.insert(schema.lobbyPlayers).values({ lobbyId: lobby.id, playerId: joga.id });
    expect((await deleteMyAccount({}, form({}))).error).toMatch(/lobby em andamento/);
    expect((await row(joga.id)).status).toBe("active");

    await db.update(schema.lobbies).set({ status: "finished" }).where(eq(schema.lobbies.id, lobby.id));
    expect(await redirectOf(deleteMyAccount({}, form({})))).toMatch(/conta-excluida/);
  });
});

describe("cadastro com confirmação de e-mail ligada", () => {
  beforeEach(() => {
    vi.stubEnv("REQUIRE_EMAIL_CONFIRMATION", "true");
  });

  it("cria a conta sem confirmar, gasta o convite, manda o link e não deixa logado", async () => {
    const code = await invite();
    const to = await redirectOf(redeemInvite(code, {}, signup("Novato", "novato@exemplo.com")));
    expect(to).toBe("/confirmar-email");
    expect(h.auth.state.currentUser).toBeNull();
    expect(h.auth.users.get("novato@exemplo.com")?.confirmed).toBe(false);
    expect(h.auth.state.sentConfirmations).toEqual([
      { email: "novato@exemplo.com", redirectTo: "https://resenha.test/auth/confirm?next=/bem-vindo" },
    ]);
    const [i] = await db.select().from(schema.invites);
    expect(i.usedAt).not.toBeNull();
    expect(h.cookies.get("rh_pending_email")).toBe("novato@exemplo.com");
  });

  it("login antes de confirmar avisa e oferece reenviar; depois de confirmar entra", async () => {
    const code = await invite();
    await redirectOf(redeemInvite(code, {}, signup("Novato", "novato@exemplo.com")));
    const r = await login({}, form({ email: "novato@exemplo.com", password: "senha-forte-123" }));
    expect(r.error).toMatch(/confirmar seu e-mail/);
    expect(r.pendingEmail).toBe("novato@exemplo.com");
    // Mesmo com sessão, conta sem confirmação não vale como jogador.
    h.auth.state.currentUser = h.auth.users.get("novato@exemplo.com")!.id;
    expect(await redirectOf(requirePlayer())).toBe("/login");
    h.auth.state.currentUser = null;

    h.auth.users.get("novato@exemplo.com")!.confirmed = true;
    const ok = await redirectOf(login({}, form({ email: "novato@exemplo.com", password: "senha-forte-123" })));
    expect(ok).toBe("/");
  });

  it("senha errada de conta não confirmada continua com a mensagem genérica", async () => {
    await redirectOf(redeemInvite(await invite(), {}, signup("Novato", "novato@exemplo.com")));
    const r = await login({}, form({ email: "novato@exemplo.com", password: "outra-senha-123" }));
    expect(r.error).toBe("E-mail ou senha incorretos.");
    expect(r.pendingEmail).toBeUndefined();
  });

  it("reenviar tem freio por e-mail e não revela se a conta existe", async () => {
    await redirectOf(redeemInvite(await invite(), {}, signup("Novato", "novato@exemplo.com")));
    const a = await resendConfirmation({}, form({ email: "ninguem@exemplo.com" }));
    expect(a.ok).toMatch(/Se essa conta/);
    for (let n = 0; n < 3; n++) {
      const r = await resendConfirmation({}, form({ email: "novato@exemplo.com" }));
      expect(r.ok).toMatch(/Se essa conta/);
    }
    const blocked = await resendConfirmation({}, form({ email: "novato@exemplo.com" }));
    expect(blocked.error).toMatch(/Espere 15 minutos/);
    expect(h.auth.state.sentConfirmations).toHaveLength(4); // cadastro + 3 reenvios
  });

  it("esqueci minha senha: mesma resposta com ou sem conta, e trava por e-mail", async () => {
    const other = await requestPasswordReset({}, form({ email: "ninguem@exemplo.com" }));
    expect(other.ok).toMatch(/Se esse e-mail tiver conta/);
    for (let n = 0; n < 3; n++)
      expect((await requestPasswordReset({}, form({ email: "gui@exemplo.com" }))).ok).toBe(other.ok);
    const blocked = await requestPasswordReset({}, form({ email: "GUI@exemplo.com" }));
    expect(blocked.error).toMatch(/Espere 15 minutos/);
    expect(h.auth.state.sentResets).toHaveLength(4);
    // O freio da troca de senha não gasta o da confirmação de cadastro.
    expect((await resendConfirmation({}, form({ email: "gui@exemplo.com" }))).ok).toBeTruthy();
  });

  it("errou o e-mail: o mesmo convite refaz o cadastro na mesma conta, sem gastar outro", async () => {
    const code = await invite({ role: "organizer" });
    await redirectOf(redeemInvite(code, {}, signup("Novato", "errado@exemplo.com")));
    const to = await redirectOf(redeemInvite(code, {}, signup("NovatoCerto", "certo@exemplo.com", "outra-senha-456")));
    expect(to).toBe("/confirmar-email");
    const players = await db.select().from(schema.players);
    expect(players).toHaveLength(1);
    expect(players[0]).toMatchObject({ nickname: "NovatoCerto", role: "organizer" });
    expect(h.auth.users.has("errado@exemplo.com")).toBe(false);
    expect(h.auth.users.get("certo@exemplo.com")).toMatchObject({ id: players[0].userId, password: "outra-senha-456" });
    expect(h.auth.state.sentConfirmations.at(-1)?.email).toBe("certo@exemplo.com");
  });

  it("depois de confirmado, o convite não serve para mais nada", async () => {
    const code = await invite();
    await redirectOf(redeemInvite(code, {}, signup("Novato", "novato@exemplo.com")));
    h.auth.users.get("novato@exemplo.com")!.confirmed = true;
    await (h.client as { query: (q: string) => Promise<unknown> }).query("update auth.users set email_confirmed_at = now()");
    const r = await redeemInvite(code, {}, signup("Intruso", "intruso@exemplo.com"));
    expect(r.error).toMatch(/não vale mais/);
    expect(h.auth.users.has("novato@exemplo.com")).toBe(true);
  });

  it("e-mail que não sai: conta fica esperando e a tela avisa", async () => {
    h.auth.state.failResend = { status: 500, message: "Error sending confirmation email" };
    const to = await redirectOf(redeemInvite(await invite(), {}, signup("Novato", "novato@exemplo.com")));
    expect(to).toBe("/confirmar-email?envio=falhou");
  });

  it("admin confirma na mão quem não recebeu o e-mail", async () => {
    await redirectOf(redeemInvite(await invite(), {}, signup("Novato", "novato@exemplo.com")));
    const [novato] = await db.select().from(schema.players);
    await loggedAs("admin", "chefe");
    await confirmEmailManually(form({ playerId: novato.id }));
    expect(h.auth.users.get("novato@exemplo.com")?.confirmed).toBe(true);
  });

  it("jogador comum não confirma e-mail de ninguém", async () => {
    await redirectOf(redeemInvite(await invite(), {}, signup("Novato", "novato@exemplo.com")));
    const [novato] = await db.select().from(schema.players);
    await loggedAs("member", "comum");
    await redirectOf(confirmEmailManually(form({ playerId: novato.id })));
    expect(h.auth.users.get("novato@exemplo.com")?.confirmed).toBe(false);
  });
});

describe("agenda: lobby no horário marcado", () => {
  it("quem marcou o horário recebe o aviso da agenda; o resto, o aviso normal", async () => {
    const votou = await loggedAs("member", "votou");
    const naoVotou = await loggedAs("member", "naovotou");
    const { addDays, brNow } = await import("@/lib/agenda");
    const day = addDays(brNow().day, 1);
    await db.insert(schema.availabilityVotes).values({ day, hour: 20, playerId: votou.id });
    await loggedAs("organizer", "org");
    await redirectOf(createLobby({}, form({ format: "bo1", scheduledAt: `${day}T20:00`, serverId: "" })));
    const of = async (id: string) =>
      db.select().from(schema.notifications).where(eq(schema.notifications.playerId, id));
    const [a] = await of(votou.id);
    const [b] = await of(naoVotou.id);
    expect(await of(votou.id)).toHaveLength(1);
    expect(a.title).toContain("das 20h");
    expect(a.body).toContain("não garante vaga");
    expect(b.title).not.toContain("das 20h");
  });

  it("ações em lote: só para quem está logado, só nos próprios votos e com dados válidos", async () => {
    const { addDays, brNow } = await import("@/lib/agenda");
    const today = brNow().day;
    const tomorrow = addDays(today, 1);
    const outro = await loggedAs("member", "outro");
    await db.insert(schema.availabilityVotes).values({ day: tomorrow, hour: 20, playerId: outro.id });
    const me = await loggedAs("member", "eu");
    const mine = () => db.select().from(schema.availabilityVotes).where(eq(schema.availabilityVotes.playerId, me.id));

    await db.insert(schema.availabilityVotes).values({ day: today, hour: 21, playerId: me.id });
    expect(await copyAgendaToTomorrow(tomorrow, [21])).toEqual({});
    expect((await mine()).map((x) => [x.day, x.hour])).toEqual([[today, 21], [tomorrow, 21]]);
    // Aba aberta desde ontem, hora fora da agenda e dia inválido.
    expect((await copyAgendaToTomorrow(today, [21])).error).toContain("O dia virou");
    expect((await copyAgendaToTomorrow(tomorrow, [3])).error).toBeTruthy();
    expect((await saveAgendaVotes("lixo", [20], [])).error).toBeTruthy();
    expect((await saveAgendaVotes(tomorrow, [3], [])).error).toBeTruthy();
    expect((await saveAgendaVotes(tomorrow, [18], ["21"] as unknown as number[])).error).toBeTruthy();
    // Mesmo horário nos dois lados, seleção vazia e dia que ainda não abriu.
    expect((await saveAgendaVotes(tomorrow, [18], [18])).error).toBeTruthy();
    expect((await saveAgendaVotes(tomorrow, [], [])).error).toBeTruthy();
    expect((await saveAgendaVotes(addDays(today, 14), [18], [])).error).toBeTruthy();
    expect(await mine()).toHaveLength(2);

    expect(await saveAgendaVotes(tomorrow, [18, 20], [21])).toEqual({});
    expect((await mine()).map((x) => [x.day, x.hour])).toEqual([[today, 21], [tomorrow, 18], [tomorrow, 20]]);
    // Desmarcar o meu não mexe no voto de outra pessoa.
    expect(await saveAgendaVotes(tomorrow, [], [18, 20])).toEqual({});
    expect(await mine()).toHaveLength(1);
    expect(await db.select().from(schema.availabilityVotes)).toHaveLength(2);

    h.auth.state.currentUser = null;
    expect(await redirectOf(saveAgendaVotes(tomorrow, [20], []))).toBe("/login");
    expect(await redirectOf(copyAgendaToTomorrow(tomorrow, [20]))).toBe("/login");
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
    expect(await redirectOf(releaseMatch({}, form({ id: l.id })))).toBe("/?erro=permissao");
    expect(await redirectOf(resendToServer({}, form({ id: l.id })))).toBe("/?erro=permissao");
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
    expect((await checkInAll({}, form({ id: l.id }))).error).toMatch(/Só o organizador do lobby/);
    await extendCheckin(form({ id: l.id }));
    await reportAbandon(form({ id: l.id, playerId: jog.id }));
    expect((await makeTeams({}, form({ id: l.id, captain1: dono.id, captain2: jog.id }))).error).toMatch(
      /Só quem abriu o lobby/,
    );
    await saveMapScore(form({ id: l.id, order: "1", scoreA: "13", scoreB: "5" }));
    const r = await releaseMatch({}, form({ id: l.id }));
    expect((await resendToServer({}, form({ id: l.id }))).error).toMatch(/Só o organizador que criou/);
    expect(r.error).toMatch(/Só o organizador que criou/);
    const [row] = await roster();
    expect(row.checkedInAt).toBeNull();
    expect(await db.select().from(schema.penalties)).toHaveLength(0);
    // Só os registros de papel dos jogadores criados no teste (gatilho da 0020).
    const logs = await db.select().from(schema.auditLog);
    expect(logs.filter((l) => l.action !== "player.role_set")).toHaveLength(0);

    expect(await roster()).toHaveLength(1);

    h.auth.state.currentUser = dono.userId;
    await kickFromLobby(form({ id: l.id, playerId: jog.id }));
    expect(await roster()).toHaveLength(0);

    await loggedAs("admin", "chefe");
    // Capitães: só quem abriu o lobby escolhe, nem o admin (pedido do Gui, 14/12).
    expect((await makeTeams({}, form({ id: l.id, captain1: dono.id, captain2: jog.id }))).error).toMatch(
      /Só quem abriu o lobby/,
    );
    await cancelLobby(form({ id: l.id }));
    const [after] = await db.select().from(schema.lobbies).where(eq(schema.lobbies.id, l.id));
    expect(after.status).toBe("cancelled");
  });
});

describe("SteamID no meio da partida", () => {
  it("quem já tem stats na partida em jogo não troca nem apaga o SteamID; depois pode", async () => {
    const me = await loggedAs("member", "jogador");
    const mine = "76561199000000011";
    await db.update(schema.players).set({ steamId64: mine }).where(eq(schema.players.id, me.id));
    const [l] = await db.insert(schema.lobbies).values({ createdBy: me.id, status: "live" }).returning();
    const [m] = await db.insert(schema.matches).values({ lobbyId: l.id, format: "bo1" }).returning();
    await db.insert(schema.matchPlayerMapStats).values({ matchId: m.id, mapOrder: 1, playerId: me.id });

    const save = (steamId: string, nickname = "jogador") => updateProfile({}, form({ nickname, steamId }));
    expect((await save("76561199000000022")).fields?.steamId).toMatch(/partida em andamento/);
    expect((await save("")).fields?.steamId).toBeTruthy();
    // O nick continua livre.
    expect((await save(mine, "novo nick")).ok).toBeTruthy();

    await db.update(schema.lobbies).set({ status: "finished" }).where(eq(schema.lobbies.id, l.id));
    expect((await save("76561199000000022", "novo nick")).ok).toBeTruthy();
  });
});
