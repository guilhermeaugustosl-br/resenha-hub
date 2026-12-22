import { requirePlayer } from "@/lib/auth";
import { Simulation } from "./simulation";

export const metadata = { title: "Mix de treino · RESENHA HUB" };

/** Mix de mentira para treinar o passo a passo. Não lê nem grava nada no banco. */
export default async function SimulationPage() {
  const me = await requirePlayer();
  return <Simulation nickname={me.nickname} />;
}
