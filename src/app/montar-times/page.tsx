import { and, asc, eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { requirePlayer } from "@/lib/auth";
import type { AnyDb } from "@/lib/lobby-db";
import { DEFAULT_RATING } from "@/lib/levels";
import { nomePatente, patente } from "@/lib/patentes";
import { patentes } from "@/lib/patentes-db";
import { hasRole } from "@/lib/permissions";
import { MontarTimes } from "./montar-times";

export const metadata = { title: "Montar times · RESENHA HUB" };

export default async function MontarTimesPage() {
  const me = await requirePlayer();
  const db = getDb() as AnyDb;
  const p = schema.players;
  const admin = hasRole(me.role, "admin");
  const rows = await db
    .select({
      id: p.id,
      nickname: p.nickname,
      mu: p.ratingMu,
      sigma: p.ratingSigma,
      isTest: p.isTest,
    })
    .from(p)
    .where(admin ? eq(p.status, "active") : and(eq(p.status, "active"), eq(p.isTest, false)))
    .orderBy(asc(p.nickname));
  const pats = new Map((await patentes(db)).map((r) => [r.id, nomePatente(r.patente)]));
  const calibrando = nomePatente(patente({ ...DEFAULT_RATING, jogadas: 0 }));

  return (
    <div className="flex flex-col gap-4">
      <div>
        <h1 className="text-2xl font-bold">Montar times</h1>
        <p className="text-sm text-zinc-400">
          Marque quem vai jogar e sorteie dois times equilibrados pelo rating. Nada fica salvo: serve para combinar no
          grupo. Para jogar valendo ranking, crie um lobby.
        </p>
      </div>
      <MontarTimes
        meId={me.id}
        pessoas={rows.map((r) => ({
          id: r.id,
          nickname: r.isTest ? `${r.nickname} (teste)` : r.nickname,
          mu: r.mu,
          sigma: r.sigma,
          patente: pats.get(r.id) ?? calibrando,
        }))}
      />
    </div>
  );
}
