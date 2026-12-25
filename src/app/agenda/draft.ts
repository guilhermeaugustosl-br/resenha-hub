import { useMemo, useSyncExternalStore } from "react";

/** O que a pessoa quer em cada horário, só onde difere do que está salvo. */
export type Draft = Record<number, boolean>;

/**
 * Seleção da grade ainda não salva, por pessoa e dia. Fica na aba (sessionStorage):
 * trocar de dia, sair da Agenda ou o celular recarregar a página não perde a escolha.
 */
export const draftKey = (meId: string, day: string) => `agenda:selecao:${meId}:${day}`;

const EMPTY = "{}";
/** Vale quando o navegador não deixa usar o sessionStorage. */
const memory = new Map<string, string>();
const listeners = new Set<() => void>();

function read(key: string): string {
  try {
    return sessionStorage.getItem(key) ?? EMPTY;
  } catch {
    return memory.get(key) ?? EMPTY;
  }
}

export function setDraft(key: string, draft: Draft) {
  const text = JSON.stringify(draft);
  try {
    sessionStorage.setItem(key, text);
  } catch {
    memory.set(key, text);
  }
  listeners.forEach((l) => l());
}

/** Tira da seleção os horários que acabaram de ser gravados, pela grade ou pelo cartão. */
export function forgetHours(key: string, hours: number[]) {
  const draft: Draft = JSON.parse(read(key));
  setDraft(key, Object.fromEntries(Object.entries(draft).filter(([h]) => !hours.includes(Number(h)))));
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

export function useDraft(key: string): Draft {
  const text = useSyncExternalStore(subscribe, () => read(key), () => EMPTY);
  return useMemo(() => JSON.parse(text), [text]);
}
