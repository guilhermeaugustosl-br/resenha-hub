import type { ReactNode } from "react";

/** Topo de página: título, uma linha de apoio e, à direita, as ações. */
export function PageHeader({
  title,
  children,
  actions,
}: {
  title: ReactNode;
  /** Texto de apoio. */
  children?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <header className="flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        <h1 className="text-3xl leading-tight font-bold wrap-break-word sm:text-titulo">{title}</h1>
        {children && <div className="mt-1 max-w-prose text-zinc-300">{children}</div>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-3">{actions}</div>}
    </header>
  );
}
