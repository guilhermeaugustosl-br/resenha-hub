import Form from "next/form";
import Link from "next/link";
import { getDb } from "@/db";
import { requirePlayer } from "@/lib/auth";
import {
  auditFilterOptions,
  listAudit,
  rolesWithoutRecord,
} from "@/lib/audit-db";
import {
  actionLabel,
  auditQuery,
  describeData,
  entityHref,
  parseAuditFilters,
} from "@/lib/audit-view";
import { dateTimeBR } from "@/lib/format";
import type { AnyDb } from "@/lib/lobby-db";
import { roleLabel } from "@/lib/permissions";

export const metadata = { title: "Auditoria · RESENHA HUB" };

export default async function AuditPage({
  searchParams,
}: PageProps<"/admin/auditoria">) {
  await requirePlayer("admin");
  const f = parseAuditFilters(await searchParams);
  const db = getDb() as AnyDb;
  const [{ items, hasMore }, options, unrecorded] = await Promise.all([
    listAudit(db, f),
    auditFilterOptions(db),
    rolesWithoutRecord(db),
  ]);
  const filtered = !!(f.actor || f.action || f.entity || f.from || f.to);
  const select =
    "w-full rounded-md border border-zinc-700 bg-zinc-900 px-2 py-2 text-sm text-zinc-100 outline-none focus:border-amber-500";
  const next = hasMore
    ? `/admin/auditoria${auditQuery({ ...f, before: items.at(-1)!.id })}`
    : null;

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-bold">Auditoria</h1>
        <p className="text-sm text-zinc-400">
          Quem fez cada ação de organizador e admin, e quando. Mudança de papel
          fica registrada até quando é feita direto no banco (aparece como
          &quot;direto no banco&quot;, sem autor).
        </p>
      </div>

      {unrecorded.length > 0 && (
        <section className="rounded-xl border border-amber-500/40 bg-amber-500/5 p-4 text-sm">
          <h2 className="font-semibold text-amber-300">
            Papéis sem registro de quem deu
          </h2>
          <p className="mt-1 text-zinc-400">
            Estes jogadores têm o papel abaixo, mas nenhum registro diz qual
            admin deu (foram promovidos direto no banco ou antes da auditoria).
            Confira se está certo; para registrar, mude o papel pelo site.
          </p>
          <ul className="mt-2 flex flex-wrap gap-2">
            {unrecorded.map((p) => (
              <li
                key={p.id}
                className="rounded-full border border-zinc-700 px-3 py-1"
              >
                <Link href={`/jogadores/${p.id}`} className="hover:text-amber-300">
                  {p.nickname}
                </Link>{" "}
                <span className="text-zinc-500">· {roleLabel[p.role]}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <Form
        action="/admin/auditoria"
        className="grid grid-cols-2 gap-3 surface p-4 sm:grid-cols-6 sm:items-end"
      >
        <label className="flex flex-col gap-1 text-xs text-zinc-400">
          Quem
          <select name="quem" defaultValue={f.actor ?? ""} className={select}>
            <option value="">Todos</option>
            <option value="sistema">Sistema / direto no banco</option>
            {options.actors.map((p) => (
              <option key={p.id} value={p.id}>
                {p.nickname}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-xs text-zinc-400">
          Ação
          <select name="acao" defaultValue={f.action ?? ""} className={select}>
            <option value="">Todas</option>
            {options.actions.map((a) => (
              <option key={a} value={a}>
                {actionLabel(a)}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-xs text-zinc-400">
          Lobby ou jogador (id)
          <input
            name="alvo"
            defaultValue={f.entity ?? ""}
            placeholder="cole o id"
            className={select}
          />
        </label>
        <label className="flex flex-col gap-1 text-xs text-zinc-400">
          De
          <input type="date" name="de" defaultValue={f.from ?? ""} className={select} />
        </label>
        <label className="flex flex-col gap-1 text-xs text-zinc-400">
          Até
          <input type="date" name="ate" defaultValue={f.to ?? ""} className={select} />
        </label>
        <div className="flex gap-2">
          <button className="flex-1 rounded-md bg-amber-500 px-3 py-2 text-sm btn btn-glow text-zinc-950 hover:bg-amber-400">
            Filtrar
          </button>
          {filtered && (
            <Link
              href="/admin/auditoria"
              className="rounded-md border border-zinc-700 px-3 py-2 text-sm text-zinc-300 hover:border-zinc-500"
            >
              Limpar
            </Link>
          )}
        </div>
      </Form>

      {items.length === 0 ? (
        <p className="rounded-xl border border-dashed border-zinc-800 p-8 text-center text-zinc-500">
          {filtered ? "Nada com esses filtros." : "Nenhuma ação registrada ainda."}
        </p>
      ) : (
        <ul className="divide-y divide-zinc-800 rounded-xl border border-zinc-800">
          {items.map((it) => {
            const { text, direct } = describeData(it.action, it.data);
            const href = entityHref(it.entity, it.entityId);
            return (
              <li key={it.id} className="flex flex-col gap-1 px-4 py-3 text-sm">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  <span className="font-semibold">
                    {it.actorName ?? (direct ? "Direto no banco" : "Sistema")}
                  </span>
                  <span className="text-zinc-300">{actionLabel(it.action)}</span>
                  {direct && (
                    <span className="rounded-full bg-red-500/15 px-2 py-0.5 text-xs font-semibold text-red-400">
                      direto no banco
                    </span>
                  )}
                  <span className="ml-auto text-xs text-zinc-500">
                    {dateTimeBR.format(it.createdAt)}
                  </span>
                </div>
                {(text || href) && (
                  <div className="flex flex-wrap gap-x-3 text-xs text-zinc-400">
                    {text && <span className="break-all">{text}</span>}
                    {href && (
                      <Link href={href} className="text-amber-400 hover:underline">
                        abrir
                      </Link>
                    )}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {next && (
        <Link
          href={next}
          className="self-center rounded-md border border-zinc-700 px-4 py-2 text-sm text-zinc-300 hover:border-zinc-500"
        >
          Mais antigos
        </Link>
      )}
    </div>
  );
}
