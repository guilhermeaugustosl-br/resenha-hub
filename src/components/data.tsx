import Link from "next/link";
import type { ComponentProps, ReactNode } from "react";
import { Icon } from "@/components/icons";

/*
 * Peças de tabela e de números do Design System. A tabela em si é a classe `tabela`
 * (globals.css) dentro de um `TableBox`. Guia de uso: docs/identidade-visual.md.
 */

/** Traço de "sem dado". Não inventa zero. */
export const Dash = () => <span className="text-zinc-400">–</span>;

/** Quadro da tabela. Se faltar largura, quem rola é o quadro, nunca a página. */
export function TableBox({ className = "", ...props }: ComponentProps<"div">) {
  // `relative`: sem ele, um texto `sr-only` da tabela alarga a página no celular.
  return <div className={`painel relative overflow-x-auto ${className}`} {...props} />;
}

/** Linha de quem está vendo. */
export const MY_ROW = "bg-amber-500/10";

/** Quadro de números: uma lista só, com as divisões desenhadas pelas células. */
export function StatPanel({ className = "", ...props }: ComponentProps<"dl">) {
  return <dl className={`painel grid overflow-hidden ${className}`} {...props} />;
}

/** Borda das células de um quadro dividido: a de cima e a da esquerda somem atrás da borda do quadro. */
export const CELL = "-mt-px -ml-px border-t border-l border-zinc-700";

/** Um número do quadro. `mini` põe rótulo e valor na mesma linha. */
export function Stat({ label, hint, mini, children }: { label: ReactNode; hint?: ReactNode; mini?: boolean; children: ReactNode }) {
  if (mini)
    return (
      <div className={`${CELL} flex flex-wrap items-baseline gap-x-3 px-4 py-3`}>
        <dt className="text-sm text-zinc-300">{label}</dt>
        <dd className="ml-auto font-display text-lg leading-tight font-bold text-zinc-100 tabular-nums">{children}</dd>
        {hint && <dd className="w-full text-meta text-zinc-400">{hint}</dd>}
      </div>
    );
  return (
    <div className={`${CELL} p-4`}>
      <dt className="text-sm text-zinc-300">{label}</dt>
      <dd className="mt-1 font-display text-2xl leading-tight font-bold text-zinc-100 tabular-nums">{children}</dd>
      {hint && <dd className="mt-1 text-meta text-zinc-400">{hint}</dd>}
    </div>
  );
}

/** Quadro V ou D. */
export function ResultMark({ won, className = "size-6 text-sm" }: { won: boolean; className?: string }) {
  return (
    <span
      title={won ? "Vitória" : "Derrota"}
      className={`inline-flex shrink-0 items-center justify-center rounded-controle font-display font-bold text-zinc-950 ${won ? "bg-vitoria" : "bg-derrota"} ${className}`}
    >
      {won ? "V" : "D"}
    </span>
  );
}

/**
 * Placar com o meu lado primeiro, na cor do resultado; o outro lado fica neutro.
 * `won` nulo = quem vê não jogou: só o lado que venceu (`firstWon`) fica mais claro.
 */
export function Score({
  first,
  second,
  won,
  firstWon,
  className = "text-xl",
}: {
  first: number | null;
  second: number | null;
  won: boolean | null;
  firstWon?: boolean | null;
  className?: string;
}) {
  const neutral = (win: boolean) => (win ? "text-zinc-100" : "text-zinc-400");
  const a = won === null ? neutral(firstWon === true) : won ? "text-vitoria" : "text-derrota-hi";
  const b = won === null ? neutral(firstWon === false) : "text-zinc-300";
  return (
    <span className={`font-display leading-none font-bold whitespace-nowrap tabular-nums ${className}`}>
      <span className={a}>{first ?? "?"}</span>
      <span className="mx-[0.2em] text-zinc-400">:</span>
      <span className={b}>{second ?? "?"}</span>
    </span>
  );
}

/** Variação com sinal: verde sobe, vermelho desce. */
export function Delta({ value, className = "" }: { value: number; className?: string }) {
  const tone = value > 0 ? "text-vitoria" : value < 0 ? "text-derrota-hi" : "text-zinc-400";
  return <span className={`tabular-nums ${tone} ${className}`}>{value > 0 ? `+${value}` : value < 0 ? `−${-value}` : "0"}</span>;
}

/** Bloco que abre e fecha, para explicação e ferramenta de pouco uso. */
export function Disclosure({ title, className = "", children, ...props }: Omit<ComponentProps<"details">, "title"> & { title: ReactNode }) {
  return (
    <details className={`painel group/abre ${className}`} {...props}>
      <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 rounded-cartao px-4 py-2 text-sm font-medium text-zinc-100 transition-colors hover:text-amber-300 active:bg-zinc-100/5 [&::-webkit-details-marker]:hidden">
        <span className="min-w-0">{title}</span>
        <Icon name="seta" className="size-5 transition-transform duration-200 ease-mola group-open/abre:rotate-90 motion-reduce:transition-none" />
      </summary>
      <div className="px-4 pt-1 pb-4 text-sm leading-relaxed text-zinc-300">{children}</div>
    </details>
  );
}

/** Aparência de um item da fila de opções (ordem do ranking, mapa da série, colunas). */
export const chipClass = (active: boolean) =>
  `aperta inline-flex min-h-11 shrink-0 items-center justify-center rounded-controle border px-4 text-sm font-medium whitespace-nowrap ${
    active ? "border-amber-500 bg-amber-500/15 text-amber-300" : "border-zinc-700 bg-zinc-900 text-zinc-300 hover:border-linha-campo hover:text-zinc-100"
  }`;

/** Fila de opções: no celular rola de lado, até a beira da tela. */
export const CHIP_ROW = "flex gap-2 overflow-x-auto p-1 max-sm:-mx-4 max-sm:px-4 sm:-m-1 sm:flex-wrap";

export function ChipLink({ active, ...props }: ComponentProps<typeof Link> & { active: boolean }) {
  return <Link scroll={false} aria-current={active ? "page" : undefined} className={chipClass(active)} {...props} />;
}

/** Título de seção com um link opcional do lado. */
export function SectionHead({ title, children }: { title: ReactNode; children?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-4">
      <h2 className="section-title text-xl">{title}</h2>
      {children}
    </div>
  );
}

/** Seta que recua e avança com o mouse em cima do `group/seta`. */
export const ARROW = "transition-transform duration-300 ease-recuo group-hover/seta:translate-x-1 motion-reduce:transform-none";

/** Link de texto com seta e 44 px de toque. */
export function MoreLink({ className = "", children, ...props }: ComponentProps<typeof Link>) {
  return (
    <Link className={`group/seta inline-flex min-h-11 items-center gap-1 text-sm font-medium text-amber-300 hover:text-amber-200 ${className}`} {...props}>
      {children}
      <Icon name="seta" className={`size-4 ${ARROW}`} />
    </Link>
  );
}

/** Aviso de lista vazia. */
export function Empty({ children }: { children: ReactNode }) {
  return <p className="rounded-cartao border border-dashed border-zinc-700 px-4 py-8 text-center text-sm text-zinc-300">{children}</p>;
}

/** Quadro de lista: um `<li>` por linha, com divisória. */
export const LIST = "painel divide-y divide-zinc-700";

/** Link no meio de um texto. */
export const LINK = "text-amber-300 underline underline-offset-2 hover:text-amber-200";
