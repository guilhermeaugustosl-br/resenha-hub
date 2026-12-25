import { cookies } from "next/headers";
import { RECADO_COOKIE, parseRecado, type Recado } from "./recado-texto";

/**
 * Card de "realizado": a ação do servidor deixa o recado num cookie curto e a
 * página que abre em seguida mostra (components/recado.tsx). Funciona com e sem
 * `redirect`. Só para ação cujo resultado não fica escrito ao lado do botão.
 */
export async function recado(titulo: string, opts: { texto?: string; tom?: Recado["tom"] } = {}): Promise<void> {
  const value: Recado = { id: crypto.randomUUID(), titulo, tom: opts.tom ?? "ok", texto: opts.texto };
  // Sem httpOnly: o navegador apaga assim que mostra, para não repetir ao recarregar.
  (await cookies()).set(RECADO_COOKIE, JSON.stringify(value), { path: "/", maxAge: 60, sameSite: "lax" });
}

/** A ação não passou: diz o motivo em vez de não acontecer nada. */
export async function recadoErro(motivo: string): Promise<void> {
  await recado("Não deu certo", { texto: motivo, tom: "erro" });
}

export async function lerRecado(): Promise<Recado | null> {
  return parseRecado((await cookies()).get(RECADO_COOKIE)?.value);
}
