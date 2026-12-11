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
  const users = new Map<string, { id: string; password: string }>();
  const state = {
    currentUser: null as string | null,
    failCreate: null as string | null,
    /** Roda logo depois de criar a conta (para simular corrida com outro cadastro). */
    afterCreate: null as null | (() => Promise<void>),
  };
  return {
    state,
    users,
    admin: {
      auth: {
        admin: {
          async createUser({ email, password }: { email: string; password: string }) {
            if (state.failCreate) return { data: { user: null }, error: { message: state.failCreate } };
            if (users.has(email))
              return { data: { user: null }, error: { message: "User already registered" } };
            const id = randomUUID();
            users.set(email, { id, password });
            await client().query("insert into auth.users (id, email) values ($1, $2)", [id, email]);
            await state.afterCreate?.();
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
          return { data: { user: state.currentUser ? { id: state.currentUser } : null } };
        },
        async signInWithPassword({ email, password }: { email: string; password: string }) {
          const u = users.get(email);
          if (!u || u.password !== password) return { error: { message: "Invalid login credentials" } };
          state.currentUser = u.id;
          return { error: null };
        },
        async signOut() {
          state.currentUser = null;
          return { error: null };
        },
      },
    },
  };
}
