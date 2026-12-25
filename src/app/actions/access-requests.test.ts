/** Pedido de acesso: formulário público, decisão do admin e cadastro pelo link aprovado. */
import { eq, sql } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as schema from "@/db/schema";
import type { AnyDb } from "@/lib/lobby-db";
import { createTestDb } from "@/test/pglite";
import { fakeAuth, redirectOf } from "@/test/server-mocks";

const h = vi.hoisted(() => ({
  db: null as unknown,
  auth: null as unknown as ReturnType<typeof import("@/test/server-mocks").fakeAuth>,
  cookies: new Map<string, string>(),
  ip: "10.0.0.1",
}));

vi.mock("server-only", () => ({}));
vi.mock("@/db", async () => ({ getDb: () => h.db, schema: await import("@/db/schema") }));
vi.mock("next/navigation", async () => ({ redirect: (await import("@/test/server-mocks")).redirect }));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("next/headers", () => ({
  headers: async () => new Headers({ host: "resenha.test", "x-real-ip": h.ip }),
  cookies: async () => ({
    get: (name: string) => (h.cookies.has(name) ? { name, value: h.cookies.get(name) } : undefined),
    set: (name: string, value: string) => void h.cookies.set(name, value),
    getAll: () => [],
  }),
}));
vi.mock("@/lib/supabase/server", () => ({ createSupabaseServerClient: async () => h.auth.server }));
vi.mock("@/lib/supabase/admin", () => ({ createSupabaseAdminClient: () => h.auth.admin }));

const { requestAccess, approveAccessRequest, rejectAccessRequest } = await import("./access-requests");
const { redeemInvite } = await import("./auth");
const { deleteMyAccount } = await import("./profile");
const { ACCESS, listAccessRequests } = await import("@/lib/access-requests");

const r = schema.accessRequests;
let db: AnyDb;

beforeEach(async () => {
  const t = await createTestDb();
  db = t.db as unknown as AnyDb;
  h.db = db;
  h.auth = fakeAuth(() => t.client);
  h.cookies.clear();
  h.ip = "10.0.0.1";
  vi.unstubAllEnvs();
}, 30_000);

const form = (data: Record<string, string>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(data)) f.set(k, v);
  return f;
};
const ask = (nickname = "Novato", email = "novato@exemplo.com", extra = {}) =>
  requestAccess({}, form({ nickname, email, message: "", ...extra }));

async function loggedAs(role: "member" | "organizer" | "admin", nickname: string = role) {
  const { data } = await h.auth.admin.auth.admin.createUser({ email: `${nickname}@exemplo.com`, password: "senha-forte-123" });
  const [p] = await db.insert(schema.players).values({ userId: data.user!.id, nickname, role }).returning();
  h.auth.state.currentUser = data.user!.id;
  return p;
}
const only = async () => {
  const rows = await db.select().from(r);
  expect(rows).toHaveLength(1);
  return rows[0];
};
const approve = async (id?: string) => approveAccessRequest({}, form({ id: id ?? (await only()).id }));
const codeOf = (link?: string) => link!.split("/convite/")[1];
const signup = (link: string | undefined, nickname = "Novato", email = "novato@exemplo.com") =>
  redeemInvite(codeOf(link), {}, form({ nickname, email, password: "senha-forte-123", confirm: "senha-forte-123" }));

describe("pedir acesso", () => {
  it("grava o pedido limpo e avisa só os admins", async () => {
    const admin = await loggedAs("admin");
    await loggedAs("organizer");
    const res = await ask(" Novato ", " NOVATO@exemplo.com", { message: "  amigo   do Gui " });
    expect(res.ok).toContain("Pedido enviado");
    expect(await only()).toMatchObject({ nickname: "Novato", email: "novato@exemplo.com", message: "amigo do Gui", status: "pending" });
    const avisos = await db.select().from(schema.notifications);
    expect(avisos).toHaveLength(1);
    expect(avisos[0]).toMatchObject({ playerId: admin.id, kind: "access_request", href: "/admin/pedidos" });
  });

  it("recusa campo inválido e finge aceitar robô", async () => {
    expect((await ask("x", "nada")).fields).toMatchObject({ nickname: expect.any(String), email: expect.any(String) });
    expect((await ask("Novato", "a@b.com", { message: "x".repeat(201) })).fields).toHaveProperty("message");
    expect((await ask("Robo", "robo@exemplo.com", { site: "http://spam" })).ok).toBeTruthy();
    expect(await db.select().from(r)).toHaveLength(0);
  });

  it("não revela se o e-mail já tem pedido ou conta, e não duplica", async () => {
    await loggedAs("admin");
    const first = await ask();
    expect(await ask("Outro")).toEqual(first);
    expect((await only()).nickname).toBe("Novato");
    expect(await ask("admin", "admin@exemplo.com")).toEqual(first);
    const { pending } = await listAccessRequests(db);
    expect(pending.find((p) => p.email === "admin@exemplo.com")?.notes).toEqual(["Esse e-mail já é da conta de admin"]);
  });

  it("limita por IP e pelo tamanho da fila", async () => {
    for (let n = 0; n < ACCESS.maxPerIpDay; n++) expect((await ask(`n${n}x`, `n${n}@exemplo.com`)).ok).toBeTruthy();
    expect((await ask("demais", "demais@exemplo.com")).error).toMatch(/dessa internet/);
    await db.insert(r).values(
      Array.from({ length: ACCESS.maxPending - ACCESS.maxPerIpDay }, (_, n) => ({ nickname: `fila${n}`, email: `f${n}@exemplo.com` })),
    );
    h.ip = "10.0.0.2";
    expect((await ask("demais", "demais@exemplo.com")).error).toMatch(/fila/);
  });

  it("apaga decididos com mais de 90 dias", async () => {
    await db.insert(r).values([
      { nickname: "velho", email: "v@exemplo.com", status: "rejected", decidedAt: new Date(Date.now() - 91 * 86_400_000) },
      { nickname: "recente", email: "x@exemplo.com", status: "rejected", decidedAt: new Date() },
    ]);
    await ask();
    expect((await db.select().from(r)).map((x) => x.nickname).sort()).toEqual(["Novato", "recente"]);
  });
});

describe("decisão do admin", () => {
  it("jogador e organizador não decidem", async () => {
    await ask();
    const { id } = await only();
    for (const role of ["member", "organizer"] as const) {
      await loggedAs(role);
      expect(await redirectOf(approveAccessRequest({}, form({ id })))).toBe("/?erro=permissao");
      expect(await redirectOf(rejectAccessRequest(form({ id })))).toBe("/?erro=permissao");
    }
    expect((await only()).status).toBe("pending");
  });

  it("aprova, manda o e-mail e a pessoa cria a conta como jogador", async () => {
    await ask();
    await loggedAs("admin");
    const res = await approve();
    expect(res).toMatchObject({ emailed: true, mailTo: "novato@exemplo.com" });
    expect(h.auth.state.sentInvites).toEqual([{ email: "novato@exemplo.com", redirectTo: res.link }]);
    expect((await listAccessRequests(db)).decided[0]).toMatchObject({ state: "waiting", emailed: true });

    expect(await redirectOf(signup(res.link))).toBe("/bem-vindo");
    const [p] = await db.select().from(schema.players).where(eq(schema.players.nickname, "Novato"));
    expect(p.role).toBe("member");
    // A conta vazia do convite deu lugar à de verdade.
    const users = await db.execute(sql`select id from auth.users where email = 'novato@exemplo.com'`);
    expect((users as unknown as { rows: unknown[] }).rows).toEqual([{ id: p.userId }]);
    expect((await listAccessRequests(db)).decided[0].state).toBe("joined");
    // Já entrou: não dá para gerar outro link.
    await db.update(schema.players).set({ role: "admin" }).where(eq(schema.players.id, p.id));
    expect((await approve()).error).toMatch(/já criou a conta/);
  });

  it("sem e-mail funcionando, a aprovação vale e o admin recebe o link", async () => {
    await ask();
    await loggedAs("admin");
    h.auth.state.failInvite = { status: 400, message: "Email address not authorized" };
    const res = await approve();
    expect(res).toMatchObject({ emailed: false, ok: expect.stringContaining("e-mail não saiu") });
    expect((await only()).emailedAt).toBeNull();
    expect(await redirectOf(signup(res.link))).toBe("/bem-vindo");
  });

  it("o link só serve para o e-mail aprovado", async () => {
    await ask();
    await loggedAs("admin");
    const { link } = await approve();
    expect((await signup(link, "Intruso", "intruso@exemplo.com")).fields).toHaveProperty("email");
  });

  it("mandar outro link cancela o anterior, mesmo se a pessoa já abriu o e-mail", async () => {
    await ask();
    await loggedAs("admin");
    const first = await approve();
    const u = h.auth.users.get("novato@exemplo.com")!;
    u.confirmed = true;
    await db.execute(sql`update auth.users set email_confirmed_at = now() where id = ${u.id}`);
    const second = await approve();
    expect(second.emailed).toBe(true);
    expect((await signup(first.link)).error).toMatch(/não vale mais/);
    expect(await redirectOf(signup(second.link))).toBe("/bem-vindo");
  });

  it("com a confirmação ligada, quem abriu o e-mail entra direto; quem recebeu o link na mão confirma", async () => {
    vi.stubEnv("REQUIRE_EMAIL_CONFIRMATION", "true");
    await ask();
    await loggedAs("admin");
    const { link } = await approve();
    await db.execute(sql`update auth.users set email_confirmed_at = now() where email = 'novato@exemplo.com'`);
    expect(await redirectOf(signup(link))).toBe("/bem-vindo");

    await ask("Outro", "outro@exemplo.com");
    await db.update(schema.players).set({ role: "admin" });
    const [o] = await db.select().from(r).where(eq(r.email, "outro@exemplo.com"));
    h.auth.state.failInvite = { status: 400, message: "x" };
    const res = await approve(o.id);
    expect(await redirectOf(signup(res.link, "Outro", "outro@exemplo.com"))).toBe("/confirmar-email");
  });

  it("recusa, avisa o próximo pedido e ainda dá para aprovar depois", async () => {
    await ask();
    const admin = await loggedAs("admin");
    const { id } = await only();
    await rejectAccessRequest(form({ id }));
    expect(await only()).toMatchObject({ status: "rejected", decidedBy: admin.id });
    await rejectAccessRequest(form({ id }));
    expect(h.cookies.get("recado") ?? [...h.cookies.values()].join()).toMatch(/já decidiu/);
    await ask();
    expect((await listAccessRequests(db)).pending[0].notes).toEqual(["Já foi recusado antes"]);
    expect((await approve(id)).link).toBeTruthy();
    const log = await db.select().from(schema.auditLog);
    expect(log.map((l) => l.action)).toEqual(expect.arrayContaining(["access_request.rejected", "access_request.approved"]));
    // O e-mail da pessoa não vai para a auditoria, que não é apagada.
    expect(JSON.stringify(log)).not.toContain("novato@exemplo.com");
  });

  it("não aprova e-mail que já tem conta", async () => {
    await loggedAs("admin");
    await ask("Eu", "admin@exemplo.com");
    expect((await approve()).error).toBe("Esse e-mail já é da conta de admin.");
    expect((await only()).status).toBe("pending");
  });

  it("excluir a conta apaga o pedido", async () => {
    await ask();
    await loggedAs("admin");
    await redirectOf(signup((await approve()).link));
    await redirectOf(deleteMyAccount({}, new FormData()));
    expect(await db.select().from(r)).toHaveLength(0);
  });
});
