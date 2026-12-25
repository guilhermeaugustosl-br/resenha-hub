import Form from "next/form";
import Link from "next/link";
import { MatchResultCard } from "@/components/match-result-card";
import { Empty } from "@/components/data";
import { Icon } from "@/components/icons";
import { PageHeader } from "@/components/page-header";
import { Button, ButtonLink, Field, Select } from "@/components/ui";
import { getDb } from "@/db";
import { requirePlayer } from "@/lib/auth";
import { filtersQuery, parseFilters } from "@/lib/history";
import { historyFilterOptions, listFinishedMatches } from "@/lib/history-db";
import type { AnyDb } from "@/lib/lobby-db";
import { FilterPanel } from "./filter-panel";

export const metadata = { title: "Partidas · RESENHA HUB" };

export default async function PartidasPage({
  searchParams,
}: PageProps<"/partidas">) {
  const me = await requirePlayer();
  const f = parseFilters(await searchParams);
  const db = getDb() as AnyDb;
  const [{ items, hasMore }, options] = await Promise.all([
    // Cada cartão mostra vitória/derrota de quem está vendo (ou do jogador filtrado).
    listFinishedMatches(db, f, f.player ?? me.id),
    historyFilterOptions(db),
  ]);
  const filtered = !!(f.map || f.player || f.from || f.to || f.kind);
  const playerName = options.players.find((p) => p.id === f.player)?.nickname;

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Partidas">Histórico das partidas encerradas, com placar, times e stats.</PageHeader>

      <FilterPanel initialOpen={filtered}>
        <Form
          action="/partidas"
          className="grid grid-cols-2 gap-x-3 gap-y-4 p-4 md:grid-cols-[1fr_1.2fr_1fr_1fr_1fr_auto] md:items-end"
        >
          <Select label="Mapa" name="mapa" defaultValue={f.map ?? ""}>
            <option value="">Todos</option>
            {options.maps.map((m) => (
              <option key={m.slug} value={m.slug}>
                {m.name}
              </option>
            ))}
          </Select>
          <Select label="Jogador" name="jogador" defaultValue={f.player ?? ""}>
            <option value="">Todos</option>
            <option value={me.id}>Eu ({me.nickname})</option>
            {options.players
              .filter((p) => p.id !== me.id)
              .map((p) => (
                <option key={p.id} value={p.id}>
                  {p.nickname}
                </option>
              ))}
          </Select>
          <Field novo type="date" label="De" name="de" defaultValue={f.from ?? ""} />
          <Field novo type="date" label="Até" name="ate" defaultValue={f.to ?? ""} />
          <Select label="Tipo" name="tipo" defaultValue={f.kind ?? ""}>
            <option value="">Todas</option>
            <option value="valendo">Valendo</option>
            <option value="treino">Treino</option>
          </Select>
          <div className="flex gap-2 self-end max-md:flex-col">
            <Button variant="secundario">Filtrar</Button>
            {filtered && (
              <ButtonLink variant="leve" href="/partidas">
                Limpar
              </ButtonLink>
            )}
          </div>
        </Form>
      </FilterPanel>

      {items.length === 0 ? (
        <Empty>
          {filtered
            ? "Nenhuma partida com esses filtros."
            : "Nenhuma partida encerrada ainda. Elas aparecem aqui assim que o resultado sai."}
        </Empty>
      ) : (
        <ul className="stagger flex flex-col gap-2">
          {items.map((it) => (
            <li key={it.id}>
              <MatchResultCard
                item={it}
                povLabel={playerName && f.player !== me.id ? playerName : undefined}
              />
            </li>
          ))}
        </ul>
      )}

      {(f.page > 1 || hasMore) && (
        <nav aria-label="Páginas do histórico" className="flex justify-between text-sm">
          {f.page > 1 ? (
            <Link
              href={`/partidas${filtersQuery(f, { page: f.page - 1 })}`}
              className="inline-flex min-h-11 items-center gap-1 font-medium text-amber-300 hover:text-amber-200"
            >
              <Icon name="volta" className="size-4" />
              Mais recentes
            </Link>
          ) : (
            <span />
          )}
          {hasMore && (
            <Link
              href={`/partidas${filtersQuery(f, { page: f.page + 1 })}`}
              className="inline-flex min-h-11 items-center gap-1 font-medium text-amber-300 hover:text-amber-200"
            >
              Mais antigas
              <Icon name="seta" className="size-4" />
            </Link>
          )}
        </nav>
      )}
    </div>
  );
}
