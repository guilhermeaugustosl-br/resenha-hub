import { roleComposition, roleLabel, type PlayerRoles } from "@/lib/cs-roles";

/**
 * Funções declaradas pelo jogador, em uma linha: "AWPer / Support".
 * Sem escolha: nada (ou "funções não informadas" se `showEmpty`).
 */
export function RoleTags({
  roles,
  showEmpty = false,
  className = "",
}: {
  roles: PlayerRoles;
  showEmpty?: boolean;
  className?: string;
}) {
  const main = roleLabel(roles.main);
  const alt = roleLabel(roles.alt);
  if (!main)
    return showEmpty ? <span className={`text-meta text-zinc-400 ${className}`}>funções não informadas</span> : null;
  return (
    <span
      className={`inline-flex min-w-0 items-center gap-1 text-meta ${className}`}
      title={`Função principal: ${main}${alt ? ` · secundária: ${alt}` : ""} (preferência do jogador)`}
    >
      <span className="truncate font-medium text-zinc-100">{main}</span>
      {alt && (
        <>
          <span aria-hidden className="text-zinc-400">/</span>
          <span className="truncate text-zinc-400">{alt}</span>
        </>
      )}
    </span>
  );
}

/**
 * Composição do time pelas funções PRINCIPAIS declaradas ("AWPer ×2 · IGL").
 * Só informação: não bloqueia nem muda nada no time.
 */
export function RoleComposition({ players, className = "" }: { players: PlayerRoles[]; className?: string }) {
  const comp = roleComposition(players);
  const missing = players.filter((p) => !p.main).length;
  if (!comp.length) return null;
  return (
    <p className={`flex flex-wrap items-center gap-1 text-meta text-zinc-400 ${className}`}>
      <span className="sr-only">Funções principais declaradas:</span>
      {comp.map((c) => (
        <span
          key={c.key}
          className={`rounded-controle border px-2 py-0.5 ${c.count >= 2 ? "border-amber-700 text-amber-300" : "border-zinc-700 text-zinc-300"}`}
        >
          {c.label}
          {c.count >= 2 && <span className="tabular-nums"> ×{c.count}</span>}
        </span>
      ))}
      {missing > 0 && <span className="text-zinc-400">+{missing} sem função</span>}
    </p>
  );
}
