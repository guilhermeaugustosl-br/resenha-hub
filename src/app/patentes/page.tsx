import Link from "next/link";
import { redirect } from "next/navigation";
import { getDb } from "@/db";
import { LINK, TableBox } from "@/components/data";
import { PageHeader } from "@/components/page-header";
import { PatenteBadge } from "@/components/patente";
import { Card } from "@/components/ui";
import { requirePlayer } from "@/lib/auth";
import type { AnyDb } from "@/lib/lobby-db";
import {
  escada,
  PARTIDAS_CALIBRACAO,
  PONTOS_POR_DIVISAO,
  PONTOS_POR_NOTA,
  TOPO,
  PATENTES_VISIVEIS,
  VAGAS_TOPO,
} from "@/lib/patentes";
import { patentes } from "@/lib/patentes-db";

export const metadata = { title: "Patentes · RESENHA HUB" };

export default async function PatentesPage() {
  const me = await requirePlayer();
  if (!PATENTES_VISIVEIS) redirect("/ranking");
  const rows = await patentes(getDb() as AnyDb);
  const mine = rows.find((r) => r.id === me.id);
  const porDegrau = new Map<string, string[]>();
  for (const r of rows) {
    if (r.patente.kind !== "patente") continue;
    const k = r.patente.divisao
      ? `${r.patente.nome} ${r.patente.divisao}`
      : r.patente.nome;
    porDegrau.set(k, [...(porDegrau.get(k) ?? []), r.nickname]);
  }
  const calibrando = rows.filter((r) => r.patente.kind === "calibrando");

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Patentes">
        Seu RP vira pontos e os pontos viram patente. Cada divisão tem {PONTOS_POR_DIVISAO} pontos.
      </PageHeader>

      <Card title="Sua patente">
        {mine ? (
          <div className="flex flex-wrap items-center gap-3">
            <PatenteBadge p={mine.patente} mostrarPontos />
            <span className="text-sm text-zinc-400">
              {mine.patente.kind === "calibrando"
                ? `Faltam ${mine.patente.faltam} partida(s) para receber a patente.`
                : mine.patente.proxima !== null
                  ? `Faltam ${mine.patente.proxima} pontos para a próxima divisão.`
                  : "Você está no topo da escada."}
            </span>
          </div>
        ) : (
          <p className="text-sm text-zinc-400">
            Você ainda não jogou. Depois de {PARTIDAS_CALIBRACAO} partidas você
            recebe a sua patente.
          </p>
        )}
      </Card>

      <section className="flex flex-col gap-2 text-sm text-zinc-300">
        <h2 className="section-title text-xl text-zinc-100">Como funciona</h2>
        <ul className="list-disc space-y-1 pl-5">
          <li>
            Pontos = rating do <Link href="/ranking" className={LINK}>ranking</Link>{" "}
            × {PONTOS_POR_NOTA}. Ganhar dá pontos; ganhar de time mais forte dá
            mais. Perder tira pontos, perder para time mais fraco tira mais.
          </li>
          <li>
            Nas {PARTIDAS_CALIBRACAO} primeiras partidas você está calibrando: o
            rating ainda mexe muito, então a patente fica escondida.
          </li>
          <li>
            No começo até uma derrota pode render alguns pontos, porque o site
            vai ficando mais seguro sobre o seu nível.
          </li>
          <li>
            {TOPO} é para os {VAGAS_TOPO} primeiros do ranking que chegaram à
            última divisão.
          </li>
          <li>Partidas com jogadores de teste não contam.</li>
        </ul>
      </section>

      <section className="flex flex-col gap-2">
        <h2 className="section-title text-xl">A escada</h2>
        <TableBox>
          <table className="tabela">
            <thead>
              <tr>
                <th className="text-left">Patente</th>
                <th>Pontos</th>
                <th className="text-left">Quem está</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td className="text-left font-semibold text-amber-300">{TOPO}</td>
                <td className="text-zinc-400">top {VAGAS_TOPO}</td>
                <td className="text-left whitespace-normal text-zinc-300">{porDegrau.get(TOPO)?.join(", ")}</td>
              </tr>
              {escada()
                .reverse()
                .map((d) => (
                  <tr key={d.nome}>
                    <td className="text-left">{d.nome}</td>
                    <td className="text-zinc-400">
                      {d.ate === null ? `${d.de}+` : `${d.de}–${d.ate}`}
                    </td>
                    <td className="text-left whitespace-normal text-zinc-300">
                      {porDegrau.get(d.nome)?.join(", ")}
                    </td>
                  </tr>
                ))}
            </tbody>
          </table>
        </TableBox>
        {calibrando.length > 0 && (
          <p className="text-sm text-zinc-400">
            Calibrando: {calibrando.map((r) => r.nickname).join(", ")}
          </p>
        )}
      </section>
    </div>
  );
}
