"use client";

import { useSyncExternalStore } from "react";
import { EMPTY_SAVED, parseSaved, tourById, type TourSaved } from "./tours";

/**
 * Tour em andamento (memória da aba) + progresso guardado neste aparelho
 * (localStorage). É só conveniência: não vai para o banco.
 */
const KEY = "resenha:tour";

export type TourState = TourSaved & { active: { id: string; step: number; dir: 1 | -1 } | null; ready: boolean };

const SERVER: TourState = { ...EMPTY_SAVED, active: null, ready: false };
let state: TourState | null = null;
const listeners = new Set<() => void>();

function read(): TourSaved {
  try {
    return parseSaved(localStorage.getItem(KEY));
  } catch {
    return EMPTY_SAVED; // navegador sem armazenamento
  }
}

function get(): TourState {
  state ??= { ...read(), active: null, ready: true };
  return state;
}

function set(next: Partial<TourState>) {
  state = { ...get(), ...next };
  try {
    localStorage.setItem(KEY, JSON.stringify({ progress: state.progress, invited: state.invited }));
  } catch {
    // Sem armazenamento o tour funciona, só não lembra onde parou.
  }
  listeners.forEach((l) => l());
}

function subscribe(cb: () => void) {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
}

export const useTour = () => useSyncExternalStore(subscribe, get, () => SERVER);

/** Começa, ou continua de onde parou. */
export function startTour(id: string) {
  const p = get().progress[id];
  goTo(id, p && !p.done ? p.step : 0, 1);
}

function goTo(id: string, step: number, dir: 1 | -1) {
  const wasDone = get().progress[id]?.done ?? false;
  set({ active: { id, step, dir }, invited: true, progress: { ...get().progress, [id]: { step, done: wasDone } } });
}

/** Anda no tour. Depois do último passo, marca como feito. */
export function moveTour(dir: 1 | -1) {
  const a = get().active;
  const tour = a && tourById(a.id);
  if (!a || !tour) return;
  const step = a.step + dir;
  if (step < 0) return;
  if (step < tour.steps.length) return goTo(a.id, step, dir);
  set({ active: null, progress: { ...get().progress, [a.id]: { step: 0, done: true } } });
}

/** "Continuar depois": fecha e guarda o passo. */
export const pauseTour = () => set({ active: null });

/** "Pular tour": fecha e esquece o passo. */
export function skipTour() {
  const a = get().active;
  if (!a) return;
  const progress = { ...get().progress };
  if (progress[a.id]?.done) progress[a.id] = { step: 0, done: true };
  else delete progress[a.id];
  set({ active: null, progress });
}

export const dismissInvite = () => set({ invited: true });
