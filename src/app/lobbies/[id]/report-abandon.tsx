import { reportAbandon } from "@/app/actions/discipline";
import { Disclosure } from "@/components/data";
import { Button, Field, Select } from "@/components/ui";

/** Organizador registra quem abandonou a partida (segue a escada de punições). */
export function ReportAbandon({
  lobbyId,
  players,
  meId,
  reported,
}: {
  lobbyId: string;
  players: { playerId: string; nickname: string }[];
  meId: string;
  /** Quem já tem abandono registrado neste lobby. */
  reported: string[];
}) {
  const options = players.filter((p) => p.playerId !== meId && !reported.includes(p.playerId));
  return (
    <Disclosure title="Alguém abandonou a partida?">
      <div className="flex flex-col gap-4">
        {reported.length > 0 && (
          <p>Já registrado: {players.filter((p) => reported.includes(p.playerId)).map((p) => p.nickname).join(", ")}.</p>
        )}
        {options.length > 0 && (
          <form action={reportAbandon} className="flex flex-col gap-4">
            <input type="hidden" name="id" value={lobbyId} />
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Select label="Jogador" name="playerId" required>
                {options.map((p) => (
                  <option key={p.playerId} value={p.playerId}>
                    {p.nickname}
                  </option>
                ))}
              </Select>
              <Field label="Observação (opcional)" name="note" maxLength={300} placeholder="Saiu no 2º mapa e não voltou" />
            </div>
            <Button variant="perigo" className="self-start">
              Registrar abandono
            </Button>
          </form>
        )}
        <p className="text-zinc-300">
          Tira 20 pontos do Nível de Comprometimento (desconta no RP). Dá para anular em Comprometimento.
        </p>
      </div>
    </Disclosure>
  );
}
