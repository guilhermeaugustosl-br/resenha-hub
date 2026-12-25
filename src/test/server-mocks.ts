/**
 * Dublês do que as ações do servidor usam por fora do nosso código (Next e
 * Supabase), para testar permissões e fluxos com o banco PGlite de verdade.
 * Uso: vi.mock(...) no arquivo de teste apontando para estas funções.
 */
import { randomUUID } from "node:crypto";
import type { PGlite } from "@electric-sql/pglite";

/** redirect() do Next lança; aqui lança um erro que dá para conferir. */
export class Redirect extends Error {
  constructor(public url: string) {
    super(`REDIRECT ${url}`);
  }
}
export const redirect = (url: string): never => {
  throw new Redirect(url);
};

/** Captura o destino de um redirect (ou null se a função terminou sem redirecionar). */
export async function redirectOf(p: Promise<unknown>): Promise<string | null> {
  try {
    await p;
    return null;
  } catch (e) {
    if (e instanceof Redirect) return e.url;
    throw e;
  }
}

/** Supabase Auth de mentira: contas em memória + linha em auth.users no PGlite. */
export function fakeAuth(client: () => PGlite) {
  const users = new Map<string, { id: string; password: string; confirmed: boolean }>();
  const byId = (id: string) => [...users.entries()].find(([, u]) => u.id === id);
  const state = {
    currentUser: null as string | null,
    failCreate: null as string | null,
    /** Roda logo depois de criar a conta (para simular corrida com outro cadastro). */
    afterCreate: null as null | (() => Promise<void>),
    /** E-mails de confirmação "enviados" (resend type=signup). */
    sentConfirmations: [] as { email: string; redirectTo?: string }[],
    /** E-mails de convite "enviados" (pedido de acesso aprovado). */
    sentInvites: [] as { email: string; redirectTo?: string }[],
    /** Links de troca de senha pedidos ao Supabase. */
    sentResets: [] as string[],
    failInvite: null as null | { status: number; message: string },
    failResend: null as null | { status: number; message: string },
  };
  return {
    state,
    users,
    admin: {
      auth: {
        admin: {
          async createUser({
            email,
            password,
            email_confirm = true,
          }: { email: string; password: string; email_confirm?: boolean }) {
            if (state.failCreate) return { data: { user: null }, error: { message: state.failCreate } };
            if (users.has(email))
              return { data: { user: null }, error: { message: "User already registered" } };
            const id = randomUUID();
            users.set(email, { id, password, confirmed: email_confirm });
            await client().query(
              "insert into auth.users (id, email, email_confirmed_at) values ($1, $2, $3)",
              [id, email, email_confirm ? new Date() : null],
            );
            await state.afterCreate?.();
            return { data: { user: { id } }, error: null };
          },
          async updateUserById(
            id: string,
            attrs: { email?: string; password?: string; email_confirm?: boolean },
          ) {
            const found = byId(id);
            if (!found) return { data: { user: null }, error: { message: "User not found" } };
            const [oldEmail, u] = found;
            if (attrs.email && attrs.email !== oldEmail) {
              if (users.has(attrs.email))
                return { data: { user: null }, error: { message: "A user with this email address has already been registered" } };
              users.delete(oldEmail);
              users.set(attrs.email, u);
              await client().query("update auth.users set email = $2 where id = $1", [id, attrs.email]);
            }
            if (attrs.password) u.password = attrs.password;
            if (attrs.email_confirm) {
              u.confirmed = true;
              await client().query("update auth.users set email_confirmed_at = now() where id = $1", [id]);
            }
            return { data: { user: { id } }, error: null };
          },
          /** Como o Supabase: cria a conta sem senha; se o e-mail não sai, desfaz. */
          async inviteUserByEmail(email: string, options?: { redirectTo?: string }) {
            if (state.failInvite) return { data: { user: null }, error: state.failInvite };
            if (users.get(email)?.confirmed)
              return { data: { user: null }, error: { message: "already been registered", status: 422 } };
            const id = users.get(email)?.id ?? randomUUID();
            users.set(email, { id, password: "", confirmed: false });
            await client().query(
              "insert into auth.users (id, email, invited_at) values ($1, $2, now()) on conflict (id) do nothing",
              [id, email],
            );
            state.sentInvites.push({ email, redirectTo: options?.redirectTo });
            return { data: { user: { id } }, error: null };
          },
          async deleteUser(id: string) {
            for (const [k, u] of users) if (u.id === id) users.delete(k);
            await client().query("delete from auth.users where id = $1", [id]);
            return { error: null };
          },
        },
      },
    },
    server: {
      auth: {
        async getUser() {
          if (!state.currentUser) return { data: { user: null } };
          const u = byId(state.currentUser)?.[1];
          return {
            data: {
              user: {
                id: state.currentUser,
                email_confirmed_at: !u || u.confirmed ? new Date().toISOString() : null,
              },
            },
          };
        },
        async signInWithPassword({ email, password }: { email: string; password: string }) {
          const u = users.get(email);
          if (!u || u.password !== password) return { error: { message: "Invalid login credentials" } };
          if (!u.confirmed)
            return { error: { message: "Email not confirmed", code: "email_not_confirmed", status: 400 } };
          state.currentUser = u.id;
          return { error: null };
        },
        async resend({ email, options }: { type: string; email: string; options?: { emailRedirectTo?: string } }) {
          if (state.failResend) return { data: {}, error: state.failResend };
          const u = users.get(email);
          // Como o Supabase: responde ok sempre, só manda para conta não confirmada.
          if (u && !u.confirmed) state.sentConfirmations.push({ email, redirectTo: options?.emailRedirectTo });
          return { data: {}, error: null };
        },
        async resetPasswordForEmail(email: string) {
          state.sentResets.push(email);
          return { data: {}, error: null };
        },
        async signOut() {
          state.currentUser = null;
          return { error: null };
        },
      },
    },
  };
}
