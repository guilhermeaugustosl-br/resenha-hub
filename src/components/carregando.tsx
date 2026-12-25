"use client";

import { usePathname } from "next/navigation";
import { useEffect, useLayoutEffect, useRef, type ReactNode } from "react";
import { CELL } from "@/components/data";
import { LoadingSignal } from "@/components/route-progress";
import { PageSkeleton, Skeleton } from "@/components/skeleton";
import { voltouAgora } from "@/components/surgir";

/*
 * O que aparece enquanto a página carrega: o contorno dela mesma, com o título já escrito, para nada pular quando
 * o conteúdo chega. É um componente só, usado por todos os `loading.tsx`, que escolhe o desenho pelo endereço.
 * Mudou o formato de uma página? Mude aqui também: o teste "carregar:" de e2e/ux.spec.ts mede a diferença.
 */

const vezes = (n: number, item: (i: number) => ReactNode) => Array.from({ length: n }, (_, i) => item(i));

/** Uma linha de texto: a barra é menor que a linha, o espaço ocupado é o da linha. */
const Linha = ({ className = "", alto = "h-6" }: { className?: string; alto?: string }) => (
  <span className={`flex max-w-full items-center ${alto} ${className}`}>
    <Skeleton className="h-3/5 w-full rounded!" />
  </span>
);

const Secao = ({ className = "w-40" }: { className?: string }) => <Linha alto="h-7" className={className} />;

/** Topo da página. `linhas`: quantas linhas de apoio, no celular e no computador. */
function Topo({ titulo, linhas = [1, 1] }: { titulo?: string; linhas?: [number, number] }) {
  return (
    <div>
      {titulo ? (
        <h1 className="text-3xl leading-tight font-bold sm:text-titulo">{titulo}</h1>
      ) : (
        <Linha alto="h-9.5 sm:h-11" className="w-52" />
      )}
      {linhas[0] > 0 && (
        <div className="mt-1 max-w-prose">
          {vezes(linhas[0], (i) => (
            <Linha key={i} className={`${i >= linhas[1] ? "sm:hidden" : ""} ${i === linhas[0] - 1 ? "w-3/5" : "w-full"}`} />
          ))}
        </div>
      )}
    </div>
  );
}

const Bola = ({ className }: { className: string }) => <Skeleton className={`shrink-0 rounded-full! ${className}`} />;

const Lista = ({ n, className }: { n: number; className: string }) => (
  <div className="stagger flex flex-col gap-2">
    {vezes(n, (i) => (
      <div key={i} className={`painel flex items-center gap-4 px-4 ${className}`}>
        <Skeleton className="h-8 w-16 shrink-0" />
        <div className="min-w-0 flex-1">
          <Linha className="w-3/5" />
          <Linha alto="h-5" className="w-2/5" />
        </div>
      </div>
    ))}
  </div>
);

const Tabela = ({ n }: { n: number }) => (
  <div className="painel overflow-hidden">
    <div className="h-10" />
    {vezes(n, (i) => (
      <div key={i} className="flex h-14 items-center gap-3 border-t border-zinc-700/60 px-4 md:h-12">
        <Linha className="w-5" />
        <Bola className="size-9 md:size-7" />
        <Linha className="w-32" />
        <Linha className="ml-auto w-12" />
      </div>
    ))}
  </div>
);

const Cartoes = ({ n, alto }: { n: number; alto: string }) => (
  <div className="stagger grid gap-4 md:grid-cols-2">
    {vezes(n, (i) => (
      <div key={i} className={`painel flex flex-col gap-3 p-4 ${alto}`}>
        <Linha className="w-2/5" />
        <Skeleton className="min-h-0 w-full flex-1" />
        <Linha className="w-3/5" />
      </div>
    ))}
  </div>
);

const Inicio = () => (
  <div className="flex flex-col gap-8">
    <div className="grid gap-4 lg:grid-cols-[1.25fr_1fr]">
      <div className="painel-destaque flex flex-col gap-5 p-4 sm:p-6">
        <div>
          <Linha alto="h-5" className="w-24" />
          <Linha alto="h-10 sm:h-12.5" className="w-3/5" />
        </div>
        <div className="flex justify-between gap-3">
          {vezes(5, (i) => (
            <Skeleton key={i} className="h-12 w-12 sm:h-14 sm:w-14" />
          ))}
        </div>
        <Skeleton className="h-9" />
        <Skeleton className="h-11 w-3/4" />
      </div>
      <div className="painel flex min-h-64 flex-col gap-4 p-4 sm:p-6">
        <Linha className="w-1/3" />
        <Linha alto="h-10" className="w-3/5" />
        <Skeleton className="flex-1" />
        <Skeleton className="h-11" />
      </div>
    </div>
    <div className="flex flex-col gap-3">
      <div className="flex h-11 items-center">
        <Secao />
      </div>
      <div className="painel flex flex-col gap-3 p-4">
        <div className="flex gap-1.5">
          {vezes(5, (i) => (
            <Skeleton key={i} className="h-18 flex-1" />
          ))}
        </div>
        <Linha alto="h-5" className="w-3/5" />
      </div>
    </div>
  </div>
);

const Lobbies = () => (
  <div className="flex flex-col gap-6 sm:gap-8">
    <Topo titulo="Lobbies" />
    <div className="painel-destaque flex flex-col gap-4 p-4 sm:p-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0 flex-1">
          <Linha className="w-32" />
          <Linha alto="mt-3 h-10 sm:h-12.5" className="w-4/5 sm:w-2/5" />
          <Linha alto="mt-1 h-5" className="w-1/2 sm:w-1/4" />
        </div>
        <Skeleton className="h-13 w-full sm:w-36" />
      </div>
      <Skeleton className="h-2.5" />
      <div className="flex gap-2">{vezes(8, (i) => <Bola key={i} className="size-8" />)}</div>
    </div>
  </div>
);

const Lobby = () => (
  <div className="flex flex-col gap-6">
    <div className="painel-destaque p-4 sm:p-6">
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0 flex-1">
          <Linha className="w-36" />
          <Linha alto="mt-3 h-9.5 sm:h-11" className="w-3/5" />
          <Linha alto="mt-1 h-5" className="w-2/5" />
        </div>
        <Skeleton className="h-16 w-20" />
      </div>
      <Skeleton className="mt-4 h-2.5" />
      <div className="mt-4 grid grid-cols-5 gap-1">
        {vezes(5, (i) => (
          <div key={i} className="flex flex-col items-center gap-2">
            <Bola className="size-7" />
            <Linha alto="h-4 sm:h-5" className="w-10" />
          </div>
        ))}
      </div>
    </div>
    <div>
      <div className="mb-3 flex min-h-11 items-center">
        <Secao className="w-32" />
      </div>
      <div className="painel grid sm:grid-cols-2">
        {vezes(10, (i) => (
          <div key={i} className="flex min-h-16 items-center gap-3 border-b border-zinc-700/50 px-4 last:border-0">
            <Bola className="size-8" />
            <Linha className="w-32" />
          </div>
        ))}
      </div>
    </div>
  </div>
);

const Ranking = () => (
  <div className="flex flex-col gap-8">
    <Topo titulo="Ranking" linhas={[3, 2]} />
    <div className="grid grid-cols-[1fr_1.12fr_1fr] items-end gap-2 sm:gap-4">
      {vezes(3, (i) => (
        <div
          key={i}
          className={`flex flex-col items-center gap-2 px-2 ${i === 1 ? "painel-destaque pt-6 pb-4 sm:pt-8 sm:pb-6" : "painel py-4"}`}
        >
          <Linha className="w-6" />
          <Bola className={i === 1 ? "size-16 sm:size-18" : "size-10"} />
          <Linha className="w-4/5" />
          <Skeleton className="h-11 w-14" />
        </div>
      ))}
    </div>
    <div className="flex flex-col gap-3">
      <div className="flex gap-2 overflow-hidden p-1 sm:-m-1">
        {vezes(7, (i) => (
          <Skeleton key={i} className="h-11 w-20 shrink-0" />
        ))}
      </div>
      <Tabela n={8} />
    </div>
  </div>
);

const Partidas = () => (
  <div className="flex flex-col gap-6">
    <Topo titulo="Partidas" linhas={[2, 1]} />
    <div className="painel h-11.5 md:h-26.5" />
    <Lista n={6} className="h-28 sm:h-23.5" />
  </div>
);

const Partida = () => (
  <div className="flex flex-col gap-8">
    <div className="flex flex-col items-center gap-3 rounded-cartao border border-zinc-700 bg-zinc-950 px-4 py-5 sm:p-6">
      <Linha alto="h-5" className="w-32" />
      <div className="grid w-full grid-cols-[1fr_auto_1fr] items-center gap-4">
        {vezes(3, (i) =>
          i === 1 ? (
            <Skeleton key={i} className="h-14 w-24 sm:h-16 sm:w-36" />
          ) : (
            <div
              key={i}
              className={`flex flex-col items-center gap-2 sm:gap-4 ${i ? "sm:flex-row" : "sm:flex-row-reverse"}`}
            >
              <Bola className="size-14 sm:size-20" />
              <Linha alto="h-6 sm:h-10" className="w-4/5 sm:w-44" />
            </div>
          ),
        )}
      </div>
      <Linha className="w-44" />
      <Linha alto="h-5" className="w-36" />
    </div>
    <Skeleton className="h-11 w-full sm:w-64 sm:self-center" />
    <div className="flex flex-col gap-3">
      <Secao />
      <div className="grid gap-4 md:grid-cols-[1.6fr_1fr]">
        <div className="painel-destaque flex h-80 gap-4 p-4">
          <Skeleton className="w-2/5" />
          <div className="grid flex-1 grid-cols-2 gap-4">
            {vezes(6, (i) => (
              <Skeleton key={i} />
            ))}
          </div>
        </div>
        <Lista n={4} className="h-19" />
      </div>
    </div>
  </div>
);

const Jogador = () => (
  <div className="flex flex-col gap-8">
    <div className="painel-destaque flex flex-wrap items-center gap-4 p-4 sm:gap-6 sm:p-6">
      <Bola className="size-16 sm:size-20" />
      <div className="min-w-0 flex-1 basis-40">
        <Linha alto="h-9.5 sm:h-11" className="w-3/5" />
        <Linha alto="h-5" className="w-2/5" />
        <Linha alto="mt-1 h-6" className="w-1/2" />
      </div>
      <div className="flex w-full justify-between gap-6 border-t border-amber-500/20 pt-4 sm:w-auto sm:border-0 sm:pt-0">
        <Skeleton className="h-20 w-24" />
        <Skeleton className="h-20 w-28" />
      </div>
    </div>
    <div className="painel grid grid-cols-2 overflow-hidden md:grid-cols-4">
      {vezes(8, (i) => (
        <div key={i} className={`${CELL} px-4 ${i < 4 ? "py-4" : "py-3"}`}>
          <Linha alto="h-5" className="w-3/5" />
          <Linha alto={i < 4 ? "mt-1 h-7.5" : "h-6"} className="w-2/5" />
          {i < 4 && <Linha alto="mt-1 h-4" className="w-4/5" />}
        </div>
      ))}
    </div>
    <div className="flex flex-col gap-2">
      <Secao />
      <Tabela n={5} />
    </div>
  </div>
);

const Agenda = () => (
  <div className="mx-auto flex max-w-xl flex-col gap-6">
    <Topo linhas={[2, 2]} />
    <div className="painel p-1.5 sm:p-2">
      <div className="flex h-11 items-center justify-center">
        <Linha className="w-44" />
      </div>
      <div className="mt-1 grid grid-cols-7 gap-1">
        {vezes(7, (i) => (
          <div key={i} className="flex h-19 items-center justify-center">
            <Skeleton className="h-14 w-8" />
          </div>
        ))}
      </div>
    </div>
    <Linha alto="-mt-3 h-5" className="w-4/5 self-center" />
    <div className="painel flex flex-col gap-3 p-4 sm:p-6">
      <Linha className="w-3/5" />
      <div>
        <Linha alto="h-5" className="w-full" />
        <Linha alto="h-5" className="w-1/2 sm:hidden" />
      </div>
      <div className="grid grid-cols-3 gap-2 sm:grid-cols-9 sm:gap-1.5">
        {vezes(9, (i) => (
          <Skeleton key={i} className="h-14" />
        ))}
      </div>
      <div className="-mb-2 flex h-11 items-center justify-between">
        <Linha className="w-16" />
        <Linha className="w-16" />
      </div>
    </div>
    <Lista n={5} className="h-14" />
  </div>
);

/** Páginas de título e miolo simples. */
const SIMPLES: Record<string, { titulo: string; linhas: [number, number]; largura?: string; miolo: ReactNode }> = {
  "/mapas": { titulo: "Mapas", linhas: [3, 2], miolo: <Cartoes n={4} alto="h-72" /> },
  "/conquistas": { titulo: "Minhas conquistas", linhas: [3, 2], miolo: <Cartoes n={8} alto="h-32" /> },
  "/temporadas": { titulo: "Temporadas", linhas: [6, 3], miolo: <Tabela n={6} /> },
  "/montar-times": { titulo: "Montar times", linhas: [5, 3], miolo: <Lista n={6} className="h-14" /> },
  "/avisos": { titulo: "Avisos", linhas: [3, 2], largura: "mx-auto max-w-3xl", miolo: <Lista n={6} className="h-20" /> },
  "/perfil": { titulo: "Meu perfil", linhas: [3, 1], largura: "mx-auto max-w-xl", miolo: <div className="painel h-96" /> },
};

function desenho(path: string): ReactNode {
  const [secao, id, mais] = path.split("/").slice(1);
  if (!secao) return <Inicio />;
  if (path === "/lobbies") return <Lobbies />;
  if (path === "/ranking") return <Ranking />;
  if (path === "/partidas") return <Partidas />;
  if (path === "/agenda") return <Agenda />;
  if (id && !mais) {
    if (secao === "lobbies" && id !== "novo") return <Lobby />;
    if (secao === "partidas") return <Partida />;
    if (secao === "jogadores") return <Jogador />;
  }
  const s = SIMPLES[path];
  return (
    s && (
      <div className={`flex w-full flex-col gap-6 ${s.largura ?? ""}`}>
        <Topo titulo={s.titulo} linhas={s.linhas} />
        {s.miolo}
      </div>
    )
  );
}

export default function Carregando() {
  const formato = desenho(usePathname());
  const ref = useRef<HTMLDivElement>(null);
  // Título e cartões já têm lugar na tela: quando a página chegar, eles não entram de novo (globals.css).
  useEffect(() => {
    ref.current?.closest(".page-enter")?.setAttribute("data-do-esqueleto", "");
  }, []);
  // O Next só volta ao topo quando a página chega: sem isto o esqueleto abriria rolado e pularia no fim.
  useLayoutEffect(() => {
    // Recarregar e voltar: quem devolve a rolagem é o navegador.
    if (document.readyState === "complete" && !voltouAgora()) window.scrollTo({ top: 0, behavior: "instant" });
  }, []);
  if (!formato) return <PageSkeleton />;
  return (
    <div ref={ref}>
      <LoadingSignal />
      <p role="status" className="sr-only">
        Carregando…
      </p>
      <div aria-hidden data-esqueleto data-sem-surgir>
        {formato}
      </div>
    </div>
  );
}
