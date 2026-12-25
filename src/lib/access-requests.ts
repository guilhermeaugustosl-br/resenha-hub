/**
 * "Pedir acesso": quem não tem conta deixa nick e e-mail em /pedir-acesso e um
 * admin decide em /admin/pedidos. Aprovar cria um convite comum (uso único)
 * preso ao e-mail do pedido, e o Supabase manda o link por e-mail.
 *
 * O formulário é público, então a resposta nunca diz se o e-mail ou o nick já
 * existem: quem vê isso é o admin, na lista.
 */
import { and, desc, eq, gt, inArray, isNull, lt, ne, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import * as schema from "@/db/schema";
import { auditTx } from "./audit";
import { lookupHash, newInviteCode } from "./crypto";
import type { AnyDb } from "./lobby-db";
import { isActiveMember } from "./members";
import { accessRequestText } from "./notifications";
import { notifyManyTx } from "./notifications-db";

const r = schema.accessRequests;

export const ACCESS = {
  /** Pedidos por dia vindos do mesmo IP. Folga para quem divide a internet do celular. */
  maxPerIpDay: 5,
  /** Pedidos esperando ao mesmo tempo. Passou disso é robô: o formulário para de aceitar. */
  maxPending: 50,
  /** Pedido decidido some depois disso (política de privacidade). */
  keepDays: 90,
  /** Validade do link depois de aprovado. */
  inviteDays: 7,
} as const;

export type NewAccessRequest = { nickname: string; email: string; message: string | null };

/** Grava o pedido e avisa os admins no sininho. E-mail que já está na fila não entra de novo. */
export async function submitAccessRequest(
  db: AnyDb,
  data: NewAccessRequest,
  ip: string | null,
): Promise<"ok" | "too_many" | "queue_full"> {
  return db.transaction(async (t) => {
    const tx = t as AnyDb;
    // Um de cada vez: sem isso, pedidos simultâneos passariam juntos pelos limites.
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext('access_requests'))`);
    const la = schema.loginAttempts;
    const key = ip ? lookupHash(`access-ip:${ip}`) : null;
    if (key) {
      const mine = await tx.$count(la, and(eq(la.keyHash, key), gt(la.createdAt, sql`now() - interval '1 day'`)));
      if (mine >= ACCESS.maxPerIpDay) return "too_many";
      await tx.insert(la).values({ keyHash: key });
    }
    await tx
      .delete(r)
      .where(and(ne(r.status, "pending"), lt(r.decidedAt, sql`now() - make_interval(days => ${ACCESS.keepDays})`)));
    if ((await tx.$count(r, eq(r.status, "pending"))) >= ACCESS.maxPending) return "queue_full";

    const created = await tx.insert(r).values(data).onConflictDoNothing().returning({ id: r.id });
    if (!created.length) return "ok";
    const p = schema.players;
    const admins = await tx
      .select({ id: p.id })
      .from(p)
      .where(and(inArray(p.role, ["admin", "superadmin"]), isActiveMember()));
    await notifyManyTx(
      tx,
      admins.map((a) => a.id),
      accessRequestText(data.nickname),
    );
    return "ok";
  });
}

export type Decision =
  | { ok: true; id: string; nickname: string; email: string; code: string }
  | { ok: false; error: string };

/**
 * Aprova (ou gera outro link para quem já foi aprovado e não entrou). O convite
 * anterior deste pedido deixa de valer. Recusado também pode ser aprovado.
 */
export async function approveAccessRequestTx(db: AnyDb, actorId: string, id: string): Promise<Decision> {
  return db.transaction(async (t) => {
    const tx = t as AnyDb;
    const [req] = await tx.select().from(r).where(eq(r.id, id)).for("update");
    if (!req) return { ok: false, error: "Esse pedido não existe mais." };
    const i = schema.invites;
    if (req.inviteId) {
      const [old] = await tx.select({ usedAt: i.usedAt }).from(i).where(eq(i.id, req.inviteId)).for("update");
      if (old?.usedAt) return { ok: false, error: `${req.nickname} já criou a conta.` };
    }
    const owner = (await accountsByEmail(tx, [req.email])).get(req.email);
    if (owner) return { ok: false, error: `Esse e-mail já é da conta de ${owner}.` };
    if (req.inviteId)
      await tx
        .update(i)
        .set({ revokedAt: new Date() })
        .where(and(eq(i.id, req.inviteId), isNull(i.revokedAt)));

    const { code, hash } = newInviteCode();
    const [invite] = await tx
      .insert(i)
      .values({
        codeHash: hash,
        role: "member",
        createdBy: actorId,
        expiresAt: new Date(Date.now() + ACCESS.inviteDays * 86_400_000),
      })
      .returning({ id: i.id });
    await tx
      .update(r)
      .set({ status: "approved", decidedBy: actorId, decidedAt: new Date(), inviteId: invite.id, emailedAt: null })
      .where(eq(r.id, id));
    await auditTx(tx, {
      actorId,
      action: req.status === "approved" ? "access_request.resent" : "access_request.approved",
      entity: "access_requests",
      entityId: id,
      data: { nickname: req.nickname },
    });
    return { ok: true, id, nickname: req.nickname, email: req.email, code };
  });
}

/** Recusa um pedido em aberto. Devolve o nick, ou null se outro admin já decidiu. */
export async function rejectAccessRequestTx(db: AnyDb, actorId: string, id: string): Promise<string | null> {
  return db.transaction(async (t) => {
    const tx = t as AnyDb;
    const [req] = await tx
      .update(r)
      .set({ status: "rejected", decidedBy: actorId, decidedAt: new Date() })
      .where(and(eq(r.id, id), eq(r.status, "pending")))
      .returning({ nickname: r.nickname });
    if (!req) return null;
    await auditTx(tx, {
      actorId,
      action: "access_request.rejected",
      entity: "access_requests",
      entityId: id,
      data: { nickname: req.nickname },
    });
    return req.nickname;
  });
}

export async function markEmailed(db: AnyDb, id: string): Promise<void> {
  await db.update(r).set({ emailedAt: new Date() }).where(eq(r.id, id));
}

/** Pedido que gerou este convite: o cadastro usa o nick e só aceita este e-mail. */
export async function requestForInvite(
  db: AnyDb,
  inviteId: string,
): Promise<{ nickname: string; email: string } | null> {
  const [row] = await db
    .select({ nickname: r.nickname, email: r.email })
    .from(r)
    .where(eq(r.inviteId, inviteId))
    .limit(1);
  return row ?? null;
}

// ---------------------------------------------------------------------------
// Login no Supabase. O convite por e-mail já cria a conta lá, sem senha e sem
// jogador. Quando a pessoa se cadastra (ou o link é refeito), ela sai do caminho.

type Rows<T> = T[] | { rows: T[] };
const rowsOf = <T>(res: unknown): T[] => (Array.isArray(res) ? res : (res as Exclude<Rows<T>, T[]>).rows) as T[];

/** Conta criada só pelo convite por e-mail: ninguém se cadastrou com ela ainda. */
export async function invitedLogin(db: AnyDb, email: string): Promise<{ id: string; confirmed: boolean } | null> {
  const [u] = rowsOf<{ id: string; confirmed: boolean }>(
    await db.execute(
      sql`select u.id::text as id, u.email_confirmed_at is not null as confirmed
          from auth.users u
          where lower(u.email) = ${email.toLowerCase()} and u.invited_at is not null
            and not exists (select 1 from public.players p where p.user_id = u.id)
          limit 1`,
    ),
  );
  return u ?? null;
}

/** E-mail -> nick, para os e-mails que já têm conta. */
async function accountsByEmail(db: AnyDb, emails: string[]): Promise<Map<string, string>> {
  if (!emails.length) return new Map();
  const rows = rowsOf<{ email: string; nickname: string }>(
    await db.execute(
      sql`select lower(u.email) as email, p.nickname
          from auth.users u join public.players p on p.user_id = u.id
          where lower(u.email) in (${sql.join(emails.map((e) => sql`${e}`), sql`, `)})`,
    ),
  );
  return new Map(rows.map((x) => [x.email, x.nickname]));
}

// ---------------------------------------------------------------------------

export type AccessRequestRow = {
  id: string;
  nickname: string;
  email: string;
  message: string | null;
  createdAt: Date;
  state: "pending" | "rejected" | "waiting" | "expired" | "joined";
  emailed: boolean;
  decidedBy: string | null;
  decidedAt: Date | null;
  /** O que o admin precisa saber antes de aprovar. */
  notes: string[];
};

/** Todos os em aberto (mais antigos primeiro) e os últimos decididos. */
export async function listAccessRequests(
  db: AnyDb,
  now = new Date(),
): Promise<{ pending: AccessRequestRow[]; decided: AccessRequestRow[] }> {
  const i = schema.invites;
  const p = schema.players;
  const by = alias(p, "decided_by_player");
  const select = () =>
    db
      .select({ req: r, usedAt: i.usedAt, revokedAt: i.revokedAt, expiresAt: i.expiresAt, by: by.nickname })
      .from(r)
      .leftJoin(i, eq(i.id, r.inviteId))
      .leftJoin(by, eq(by.id, r.decidedBy));
  const [open, done] = await Promise.all([
    select().where(eq(r.status, "pending")).orderBy(r.createdAt),
    select().where(ne(r.status, "pending")).orderBy(desc(r.decidedAt)).limit(30),
  ]);

  const emails = open.map((x) => x.req.email);
  const nicks = open.map((x) => x.req.nickname.toLowerCase());
  const [accounts, taken, refused] = open.length
    ? await Promise.all([
        accountsByEmail(db, emails),
        db.select({ nick: sql<string>`lower(${p.nickname})` }).from(p).where(inArray(sql`lower(${p.nickname})`, nicks)),
        db.selectDistinct({ email: r.email }).from(r).where(and(eq(r.status, "rejected"), inArray(r.email, emails))),
      ])
    : [new Map<string, string>(), [], []];

  const row = (x: (typeof open)[number]): AccessRequestRow => {
    const { req } = x;
    const owner = accounts.get(req.email);
    const notes =
      req.status !== "pending"
        ? []
        : [
            owner && `Esse e-mail já é da conta de ${owner}`,
            !owner &&
              taken.some((t) => t.nick === req.nickname.toLowerCase()) &&
              "Já existe um jogador com esse nick. Se aprovar, a pessoa escolhe outro ao criar a conta",
            refused.some((f) => f.email === req.email) && "Já foi recusado antes",
          ].filter((n): n is string => !!n);
    const live = !!x.expiresAt && !x.revokedAt && x.expiresAt > now;
    return {
      id: req.id,
      nickname: req.nickname,
      email: req.email,
      message: req.message,
      createdAt: req.createdAt,
      state:
        req.status === "pending" ? "pending"
        : req.status === "rejected" ? "rejected"
        : x.usedAt ? "joined"
        : live ? "waiting"
        : "expired",
      emailed: !!req.emailedAt,
      decidedBy: x.by,
      decidedAt: req.decidedAt,
      notes,
    };
  };
  return { pending: open.map(row), decided: done.map(row) };
}
