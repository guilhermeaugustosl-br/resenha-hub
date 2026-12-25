"use client";

import { Component, createRef, type PointerEvent, type ReactNode } from "react";
import type { DraftRoomView } from "@/lib/draft-room";

type Picks = DraftRoomView["picks"];
type Props = {
  picks: Picks;
  phase: DraftRoomView["phase"];
  "aria-labelledby": string;
  className: string;
  children: ReactNode;
};
type Box = { x: number; y: number; width: number; height: number };
/** O que estava na tela antes da mudança. */
type Before = { photos: Map<string, { box: Box; copy: HTMLElement }>; cards: Map<Element, Box> };

const EASE = "cubic-bezier(0.16, 1, 0.3, 1)";
const FLIGHT = 600;

const still = () => document.hidden || matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Escolhas que chegaram agora. Lista desfeita ou trocada não conta: nada se move. */
function arrived(before: Picks, now: Picks): Picks {
  return now.length > before.length && before.every((p, i) => p.playerId === now[i].playerId) ? now.slice(before.length) : [];
}

/**
 * Movimento da Draft Room: a foto voa da carta até a vaga no time, as cartas que
 * sobram se ajeitam e os times fechados abrem. Parte da escolha confirmada pelo
 * servidor, então quem escolheu e quem assiste veem o mesmo, uma vez por escolha.
 * Ao abrir ou recarregar a página não há "antes", e nada se repete.
 *
 * É uma classe porque só `getSnapshotBeforeUpdate` mede a tela no instante
 * anterior à mudança.
 */
export class DraftMotion extends Component<Props> {
  root = createRef<HTMLElement>();

  box(el: Element): Box {
    const r = el.getBoundingClientRect();
    const o = this.root.current!.getBoundingClientRect();
    return { x: r.x - o.x, y: r.y - o.y, width: r.width, height: r.height };
  }

  getSnapshotBeforeUpdate(prev: Props): Before | null {
    const root = this.root.current;
    const picks = arrived(prev.picks, this.props.picks);
    if (!root || !picks.length || still()) return null;
    const photos: Before["photos"] = new Map();
    for (const { playerId } of picks) {
      const photo = root.querySelector<HTMLElement>(`[data-carta="${playerId}"] [data-foto]`);
      if (photo) photos.set(playerId, { box: this.box(photo), copy: photo.cloneNode(true) as HTMLElement });
    }
    return { photos, cards: new Map([...root.querySelectorAll("[data-carta]")].map((c) => [c, this.box(c)])) };
  }

  componentDidUpdate(prev: Props, _: unknown, before: Before | null) {
    const root = this.root.current;
    if (!root || !before) return;

    for (const [card, from] of before.cards) {
      if (!card.isConnected) continue;
      const to = this.box(card);
      const [dx, dy] = [from.x - to.x, from.y - to.y];
      if (dx || dy) card.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: "none" }], { duration: 300, easing: EASE });
    }

    // Mais de uma escolha de uma vez (conexão que voltou): uma atrás da outra.
    [...before.photos].forEach(([id, { box: from, copy }], i) => {
      const slot = root.querySelector(`[data-vaga="${id}"]`);
      const target = slot?.querySelector("[data-foto]");
      if (!slot || !target) return;
      const to = this.box(target);
      const side = from.width;
      const scale = to.width / side;
      const [dx, dy] = [to.x - from.x, to.y - from.y];
      const timing = { duration: FLIGHT, delay: i * 120, fill: "backwards" as const };

      copy.removeAttribute("data-foto");
      copy.dataset.voo = id;
      copy.setAttribute("aria-hidden", "true");
      Object.assign(copy.style, {
        position: "absolute",
        left: `${from.x}px`,
        top: `${from.y}px`,
        width: `${side}px`,
        height: `${side}px`,
        zIndex: "30",
        pointerEvents: "none",
        transformOrigin: "0 0",
      });
      root.append(copy);
      const flight = copy.animate(
        [
          { transform: "none" },
          { transform: `translate(${dx * 0.5}px, ${dy * 0.5 - 32}px) scale(${(1 + scale) / 2})`, offset: 0.45 },
          { transform: `translate(${dx}px, ${dy}px) scale(${scale})` },
        ],
        { ...timing, fill: "both", easing: "cubic-bezier(0.4, 0, 0.2, 1)" },
      );
      flight.onfinish = flight.oncancel = () => copy.remove();
      slot.animate([{ opacity: 0 }, { opacity: 0, offset: 0.75 }, { opacity: 1 }], timing);
    });

    if (this.props.phase === "done" && prev.phase !== "done") {
      const opening: Record<string, Keyframe> = {
        esquerda: { opacity: 0, transform: "translateX(-3rem)" },
        direita: { opacity: 0, transform: "translateX(3rem)" },
        meio: { opacity: 0, transform: "scale(1.8)" },
        texto: { opacity: 0, transform: "translateY(0.75rem)" },
      };
      for (const el of root.querySelectorAll<HTMLElement>("[data-abre]")) {
        const what = el.dataset.abre!;
        // Espera a última carta pousar.
        const delay = 300 + (what === "meio" ? 150 : what === "texto" ? 250 : 0);
        el.animate([opening[what], { opacity: 1, transform: "none" }], { duration: 500, delay, easing: EASE, fill: "backwards" });
      }
    }
  }

  render() {
    const { className, children } = this.props;
    return (
      <section ref={this.root} data-sem-surgir aria-labelledby={this.props["aria-labelledby"]} className={className}>
        {children}
      </section>
    );
  }
}

/** A carta inclina na direção do mouse. Toque e caneta não inclinam nada. */
export const tilt = {
  onPointerMove(e: PointerEvent<HTMLElement>) {
    if (e.pointerType !== "mouse") return;
    const r = e.currentTarget.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width - 0.5;
    const y = (e.clientY - r.top) / r.height - 0.5;
    e.currentTarget.style.setProperty("--ry", `${x * 11}deg`);
    e.currentTarget.style.setProperty("--rx", `${y * -9}deg`);
  },
  onPointerLeave(e: PointerEvent<HTMLElement>) {
    e.currentTarget.style.removeProperty("--ry");
    e.currentTarget.style.removeProperty("--rx");
  },
};
