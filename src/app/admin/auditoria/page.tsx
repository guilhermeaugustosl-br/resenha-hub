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
import { Empty, LINK, LIST } from "@/components/data";
import { PageHeader } from "@/components/page-header";
import { Badge, Button, ButtonLink, Field, Panel, Select } from "@/components/ui";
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
  const next = hasMore
    ? `/admin/auditoria${auditQuery({ ...f, before: items.at(-1)!.id })}`
    : null;

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Auditoria">
        <p>
          Quem fez cada ação de organizador e admin, e quando. Mudança de papel
          fica registrada até quando é feita direto no banco (aparece como
          &quot;direto no banco&quot;, sem autor).
        </p>
      </PageHeader>

      {unrecorded.length > 0 && (
        <Panel className="border-amber-700!">
          <h2 className="text-xl font-bold text-amber-300">
            Papéis sem registro de quem deu
          </h2>
          <p className="mt-1 max-w-prose text-sm text-zinc-300">
            Estes jogadores têm o papel abaixo, mas nenhum registro diz qual
            admin deu (foram promovidos direto no banco ou antes da auditoria).
            Confira se está certo; para registrar, mude o papel pelo site.
          </p>
          <ul className="mt-3 flex flex-wrap gap-2 text-sm">
            {unrecorded.map((p) => (
              <li key={p.id}>
                <Link
                  href={`/jogadores/${p.id}`}
                  className="flex min-h-11 items-center gap-2 rounded-controle border border-zinc-700 bg-zinc-900 px-3 hover:border-linha-campo hover:text-amber-300"
                >
                  <strong>{p.nickname}</strong>
                  <span className="text-zinc-400">{roleLabel[p.role]}</span>
                </Link>
              </li>
            ))}
          </ul>
        </Panel>
      )}

      <Form action="/admin/auditoria" className="painel grid gap-4 p-4 sm:grid-cols-2 sm:p-6 lg:grid-cols-3 lg:items-end">
        <Select label="Quem" name="quem" defaultValue={f.actor ?? ""}>
          <option value="">Todos</option>
          <option value="sistema">Sistema / direto no banco</option>
          {options.actors.map((p) => (
            <option key={p.id} value={p.id}>
              {p.nickname}
            </option>
          ))}
        </Select>
        <Select label="Ação" name="acao" defaultValue={f.action ?? ""}>
          <option value="">Todas</option>
          {options.actions.map((a) => (
            <option key={a} value={a}>
              {actionLabel(a)}
            </option>
          ))}
        </Select>
        <Field label="Lobby ou jogador (id)" name="alvo" defaultValue={f.entity ?? ""} placeholder="cole o id" />
        <Field type="date" label="De" name="de" defaultValue={f.from ?? ""} />
        <Field type="date" label="Até" name="ate" defaultValue={f.to ?? ""} />
        <div className="flex gap-3 self-end">
          <Button className="flex-1">Filtrar</Button>
          {filtered && (
            <ButtonLink variant="leve" href="/admin/auditoria">
              Limpar
            </ButtonLink>
          )}
        </div>
      </Form>

      {items.length === 0 ? (
        <Empty>
          {filtered ? "Nada com esses filtros." : "Nenhuma ação registrada ainda."}
        </Empty>
      ) : (
        <ul className={LIST}>
          {items.map((it) => {
            const { text, direct } = describeData(it.action, it.data);
            const href = entityHref(it.entity, it.entityId);
            return (
              <li key={it.id} className="flex flex-col gap-1 px-4 py-3 text-sm">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  <span className="font-semibold text-zinc-100">
                    {it.actorName ?? (direct ? "Direto no banco" : "Sistema")}
                  </span>
                  <span className="text-zinc-300">{actionLabel(it.action)}</span>
                  {direct && (
                    <Badge tone="ruim">direto no banco</Badge>
                  )}
                  <span className="text-meta text-zinc-400 sm:ml-auto">
                    {dateTimeBR.format(it.createdAt)}
                  </span>
                </div>
                {(text || href) && (
                  <div className="flex flex-wrap gap-x-3 text-zinc-400">
                    {text && <span className="min-w-0 wrap-anywhere">{text}</span>}
                    {href && (
                      <Link href={href} className={LINK}>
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
        <ButtonLink variant="secundario" href={next} className="self-center">
          Mais antigos
        </ButtonLink>
      )}
    </div>
  );
}
