import type { ReactNode } from "react";
import { LINK } from "@/components/data";
import { Steps } from "@/components/help";
import { Card } from "@/components/ui";
import { leetifyStatus } from "@/lib/external-ranks";

const STEAM_CODES = "https://help.steampowered.com/pt-br/wizard/HelpWithGameIssue/?appid=730&issueid=128";

function Ext({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className={LINK}>
      {children}
    </a>
  );
}

/**
 * Aviso de Meu perfil para quem ainda não aparece no Leetify, de onde vem o
 * Premier. Some sozinho quando a conta é encontrada; se a consulta falhar,
 * também não aparece, para não cobrar quem já tem conta.
 */
export async function LeetifyGuide({ steamId }: { steamId: string | null }) {
  if (steamId && (await leetifyStatus(steamId)) !== "sem-conta") return null;
  return (
    <div id="premier" className="scroll-mt-8">
      <Card title="Mostre seu Premier">
        <div className="flex flex-col gap-4">
          <p className="text-sm text-zinc-300">
            Seus pontos do Premier vêm do Leetify, um site grátis de estatísticas de CS2.{" "}
            {steamId ? "Ainda não achamos sua conta lá." : "Falta ligar sua conta."} É uma vez só:
          </p>
          <Steps>
            {!steamId && (
              <li>
                Preencha seu <a href="#f-steamId" className={LINK}>SteamID64</a> aqui em cima e salve.
              </li>
            )}
            <li>
              Abra o <Ext href="https://leetify.com/auth/login">leetify.com</Ext> e toque em{" "}
              <strong>Log in with Steam</strong>. Use a mesma Steam {steamId ? <>do seu SteamID64 aqui, final <strong>{steamId.slice(-4)}</strong></> : "do seu SteamID64"}.
            </li>
            <li>
              No Leetify, em <Ext href="https://leetify.com/app/data-sources">Data Sources</Ext>, ligue o Matchmaking. Ele
              pede dois códigos, que você pega na <Ext href={STEAM_CODES}>página da Steam</Ext>. Cole só no Leetify e não
              mande para ninguém.
            </li>
            <li>Volte aqui depois. Quando acharmos sua conta, este aviso some.</li>
          </Steps>
          <p className="text-meta text-zinc-400">
            O número só aparece para quem tem pontuação no Premier no momento. Nunca pedimos sua senha nem o login da Steam.
          </p>
        </div>
      </Card>
    </div>
  );
}
