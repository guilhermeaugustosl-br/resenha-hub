export const RECADO_COOKIE = "rh-recado";

export type Recado = { id: string; titulo: string; texto?: string; tom: "ok" | "neutro" | "erro" };

/** O cookie pode ser mexido no navegador: qualquer coisa fora do formato é ignorada. */
export function parseRecado(raw: string | undefined): Recado | null {
  if (!raw) return null;
  try {
    const v: unknown = JSON.parse(raw);
    if (!v || typeof v !== "object") return null;
    const { id, titulo, texto, tom } = v as Record<string, unknown>;
    if (typeof id !== "string" || typeof titulo !== "string" || !titulo) return null;
    return {
      id,
      titulo: titulo.slice(0, 80),
      texto: typeof texto === "string" ? texto.slice(0, 200) : undefined,
      tom: tom === "erro" || tom === "neutro" ? tom : "ok",
    };
  } catch {
    return null;
  }
}
