"use client";

import { useEffect, useState } from "react";
import { AVISO_KEY } from "@/components/aviso-inicio-script";
import { Icon } from "@/components/icons";
import { useInstallInvite } from "@/components/install-app";
import type { Role } from "@/lib/permissions";
import { dismissInvite, startTour, useTour } from "@/lib/tour-store";
import { pendingTours, toursFor } from "@/lib/tours";

/**
 * Uma linha no topo do Início: o convite do tour ou, sem ele, o de instalar o app. Um por visita, para o mix vir logo.
 * Só o navegador sabe se há aviso, então o lugar dele fica guardado desde o primeiro quadro (`aviso-inicio-script.ts`).
 */
export function AvisoInicio({ role, ts }: { role: Role; ts: boolean }) {
  const tour = useTour();
  const app = useInstallInvite();
  const [fechado, setFechado] = useState(false);

  const pending = tour.ready && !tour.invited ? pendingTours(role, ts, tour.progress) : [];
  const next = pending.at(0);
  const total = toursFor(role, ts).length;
  const feitos = total - pending.length;
  const aviso = fechado ? null : next ? "tour" : app.show ? "app" : null;
  const pronto = tour.ready && app.ready;

  useEffect(() => {
    if (!pronto) return;
    delete document.documentElement.dataset.avisoInicio;
    try {
      localStorage.setItem(AVISO_KEY, next || app.show ? "1" : "0");
    } catch {
      // Sem armazenamento, só não lembra se guarda o lugar.
    }
  }, [pronto, next, app.show]);

  if (!aviso) return app.dialog;

  const comecou = feitos > 0 || (!!next && (tour.progress[next.id]?.step ?? 0) > 0);
  const linha =
    aviso === "app"
      ? { nome: "Instalar o app", forte: "Resenha como app", texto: "na sua tela inicial", acao: "Instalar", ir: app.install, fechar: app.dismiss }
      : {
          nome: "Tour guiado",
          forte: feitos > 0 ? `${feitos} de ${total} tours feitos` : "Novo por aqui?",
          texto: feitos > 0 ? "" : "Tour de 1 minuto",
          acao: comecou ? "Continuar" : "Começar",
          ir: () => startTour(next?.id ?? "geral"),
          fechar: dismissInvite,
        };

  return (
    <>
      <section
        aria-label={linha.nome}
        className="flex min-h-12 items-center rounded-controle border border-zinc-700 bg-zinc-900 pl-3 text-sm sm:pl-4"
      >
        <p className="min-w-0 flex-1 truncate text-zinc-300">
          <strong className="font-semibold text-cream">{linha.forte}</strong> {linha.texto}
        </p>
        <button type="button" onClick={linha.ir} className="min-h-11 shrink-0 px-3 font-semibold text-amber-300 hover:text-amber-200">
          {linha.acao}
        </button>
        <button
          type="button"
          aria-label="Agora não"
          onClick={() => {
            setFechado(true);
            linha.fechar();
          }}
          className="flex size-11 shrink-0 items-center justify-center text-zinc-300 hover:text-zinc-100"
        >
          <Icon name="x" className="size-4" />
        </button>
      </section>
      {app.dialog}
    </>
  );
}
