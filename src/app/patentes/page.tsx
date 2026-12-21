import Link from "next/link";
import { redirect } from "next/navigation";
import { getDb } from "@/db";
import { PatenteBadge } from "@/components/patente";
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
      <div>
        <h1 className="text-2xl font-bold">Patentes</h1>
        <p className="text-sm text-zinc-400">
          Seu RP vira pontos e os pontos viram patente. Cada divisão tem{" "}
          {PONTOS_POR_DIVISAO} pontos.
        </p>
      </div>

      <section className="surface p-4">
        <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-zinc-500">
          Sua patente
        </h2>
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
      </section>

      <section className="flex flex-col gap-2 text-sm text-zinc-300">
        <h2 className="text-lg font-semibold text-zinc-100">Como funciona</h2>
        <ul className="list-disc space-y-1 pl-5">
          <li>
            Pontos = rating do <Link href="/ranking" className="text-amber-400 underline">ranking</Link>{" "}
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
        <h2 className="section-title text-lg">A escada</h2>
        <div className="overflow-x-auto rounded-xl border border-zinc-800">
          <table className="w-full text-sm">
            <thead className="bg-zinc-900 text-left text-zinc-500">
              <tr>
                <th className="px-3 py-2 font-normal">Patente</th>
                <th className="px-3 py-2 text-right font-normal">Pontos</th>
                <th className="px-3 py-2 font-normal">Quem está</th>
              </tr>
            </thead>
            <tbody>
              <tr className="border-t border-zinc-800">
                <td className="px-3 py-2 font-semibold text-amber-300">{TOPO}</td>
                <td className="px-3 py-2 text-right text-zinc-500">top {VAGAS_TOPO}</td>
                <td className="px-3 py-2 text-zinc-300">{porDegrau.get(TOPO)?.join(", ")}</td>
              </tr>
              {escada()
                .reverse()
                .map((d) => (
                  <tr key={d.nome} className="border-t border-zinc-800">
                    <td className="px-3 py-2">{d.nome}</td>
                    <td className="px-3 py-2 text-right tabular-nums text-zinc-500">
                      {d.ate === null ? `${d.de}+` : `${d.de}–${d.ate}`}
                    </td>
                    <td className="px-3 py-2 text-zinc-300">
                      {porDegrau.get(d.nome)?.join(", ")}
                    </td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
        {calibrando.length > 0 && (
          <p className="text-sm text-zinc-500">
            Calibrando: {calibrando.map((r) => r.nickname).join(", ")}
          </p>
        )}
      </section>
    </div>
  );
}
