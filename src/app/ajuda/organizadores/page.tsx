import Link from "next/link";
import { Faq, HelpSection, Steps, Tip } from "@/components/help";
import { requirePlayer } from "@/lib/auth";

export const metadata = { title: "Guia do organizador · RESENHA HUB" };

export default async function OrganizerGuidePage() {
  await requirePlayer("organizer");

  return (
    <div className="flex flex-col gap-10">
      <header className="flex flex-col gap-2">
        <Link href="/ajuda" className="text-sm text-zinc-500 hover:text-amber-400">
          ‹ Ajuda
        </Link>
        <h1 className="text-3xl font-bold">Guia do organizador</h1>
        <p className="text-zinc-400">
          Do lobby vazio ao ranking atualizado, em 6 passos. A tela do lobby atualiza sozinha para todo mundo.
        </p>
      </header>

      <HelpSection id="criar" title="1. Criar o lobby">
        <Steps>
          <li>
            Em <Link href="/lobbies" className="text-amber-400 underline">Lobbies</Link>, toque em{" "}
            <strong>Criar lobby</strong>.
          </li>
          <li>
            Escolha <strong>MD1</strong> (um mapa, o normal do mix) ou <strong>MD3</strong> (melhor de três, para
            jogos especiais).
          </li>
          <li>
            Dia e hora são opcionais (horário de Brasília). Vazio vira um lobby &ldquo;agora&rdquo;.
          </li>
          <li>
            Escolha o servidor. Se ficar em &ldquo;Definir depois&rdquo;, não dá para liberar a partida.
          </li>
          <li>
            <strong>Eu vou jogar</strong> já vem marcado: desmarque se você só vai organizar. Depois mande o link do lobby no grupo.
          </li>
          <li>
            O lobby é seu: só você (e os admins) monta times, faz check-in pelos outros, lança placar e manda a partida
            para o servidor. Lobby de outro organizador você vê, mas não mexe.
          </li>
        </Steps>
      </HelpSection>

      <HelpSection id="lista" title="2. Cuidar da lista">
        <p className="text-sm text-zinc-300">
          A galera entra sozinha. Passou de 10, vai para a fila de espera, que sobe sozinha quando alguém sai. Você pode{" "}
          <strong>remover</strong> alguém da lista ou da fila (link ao lado do nome) enquanto os times não foram montados.
        </p>
        <Tip>
          Antes de montar os times, confira se todo mundo tem SteamID64 no perfil. Quem não tiver trava o envio da
          partida para o servidor (o site avisa o nome).
        </Tip>
      </HelpSection>

      <HelpSection id="times" title="3. Montar os times">
        <Steps>
          <li>
            Com o lobby lotado e todo mundo pronto, toque em <strong>Montar times</strong>. A lista trava a partir daqui.
          </li>
          <li>
            O site mostra a divisão mais equilibrada e a chance de vitória de cada lado. Cada time tem um capitão
            (para trocar, toque em <strong>capitão</strong> ao lado de outro jogador).
          </li>
          <li>
            Ajustes: <strong>Trocar … por …</strong> troca dois jogadores de time. <strong>Sortear de novo</strong> gera
            outra divisão. <strong>Desfazer times</strong> destrava a lista.
          </li>
          <li>
            <strong>Draft dos capitães</strong> (opção ao montar): cada capitão escolhe 1 a 5 em segredo, a soma par
            ou ímpar decide quem começa, e eles escolhem um jogador por vez na
            Draft Room: tocar na carta seleciona, <strong>Escolher</strong> confirma e não tem volta. O capitão da vez vê três
            sugestões do motor, com o motivo, e pode escolher qualquer jogador. Errou o par ou ímpar? Dá para reiniciar
            antes da 1ª escolha (fica registrado).
          </li>
          <li>
            Gostou? <strong>Confirmar times</strong>. Aí começa a escolha de mapas.
          </li>
          <li>
            <strong>TeamSpeak:</strong> ao confirmar, o site leva cada um para o canal do time, que ganha o nome do
            capitão. No lobby aparece quem está fora do TS ou não ligou o dele no perfil. Alguém ficou para trás? Toque
            em <strong>Separar os times de novo</strong>.
          </li>
        </Steps>
      </HelpSection>

      <HelpSection id="mapas" title="4. Veto ou sorteio de mapas">
        <p className="text-sm text-zinc-300">
          <strong>Veto:</strong> os capitães tocam nos mapas, na vez de cada um. MD1: bans alternados até sobrar 1
          mapa. MD3: ban, ban, pick, pick e bans alternados até sobrar o desempate.
        </p>
        <p className="text-sm text-zinc-300">
          Capitão sumiu? Você pode jogar a vez dele. Errou? <strong>Recomeçar o veto</strong>.
        </p>
        <p className="text-sm text-zinc-300">
          <strong>Sorteio:</strong> prefere deixar na sorte? Antes do primeiro ban, toque em{" "}
          <strong>Sortear mapa</strong> (ou mapas, no MD3).
        </p>
      </HelpSection>

      <HelpSection id="servidor" title="5. Partida liberada">
        <p className="text-sm text-zinc-300">
          Com os mapas definidos, o lobby fica <strong>Em jogo</strong> e aparece o botão <strong>Partida liberada</strong>.
        </p>
        <Steps>
          <li>
            Toque em <strong>Partida liberada</strong> (uma vez só vale): o servidor recebe times e mapa e todo mundo vai
            para a página da partida, onde cada um toca em PARTIDA LIBERADA e o CS2 abre já conectando.
          </li>
          <li>
            O servidor fica no aquecimento, sem contagem, até todos digitarem{" "}
            <code className="text-amber-300">.ready</code>. A página mostra quem está conectado e os eventos.
          </li>
          <li>
            Se o site não conseguir falar com o servidor, a página da partida mostra um comando nas{" "}
            <strong>Ferramentas do organizador</strong>: copie e cole no console do painel. Lá também fica{" "}
            <strong>Reenviar ao servidor</strong> (servidor reiniciou ou não pegou a partida).
          </li>
          <li>
            Placar à mão, abandono e cancelar ficam no lobby: nas ferramentas, toque em <strong>Abrir o lobby</strong>.
          </li>
        </Steps>
        <Tip>
          O servidor só aceita os 10 da partida. Quem não está na lista é barrado sozinho.
        </Tip>
      </HelpSection>

      <HelpSection id="placar" title="6. Placar e encerramento">
        <p className="text-sm text-zinc-300">
          Normalmente você não precisa fazer nada: no fim do jogo o servidor manda placar, abates, mortes e ADR para o
          site, encerra a partida e atualiza os ratings e o ranking.
        </p>
        <p className="text-sm text-zinc-300">
          <strong>Se não chegar sozinho:</strong> no quadro de resultado, digite o placar de cada mapa, toque em{" "}
          <strong>Salvar</strong> e depois em <strong>Encerrar partida</strong>. Confira antes: encerrar mexe no RP
          de todo mundo.
        </p>
        <p className="text-sm text-zinc-300">
          <strong>Querem jogar outra?</strong> Na página da partida encerrada, toque em <strong>Bora mais uma</strong>{" "}
          (vale até 3 horas depois do fim). Abre um lobby novo com os mesmos jogadores e a mesma fila, e cada um só
          confirma presença. Quem não confirmar perde a vaga para o próximo da fila, sem levar falta.
        </p>
      </HelpSection>

      <HelpSection id="duvidas" title="Situações comuns">
        <div className="flex flex-col gap-2">
          <Faq q="Alguém furou depois dos times montados.">
            <p>
              Toque em <strong>Desfazer times</strong>, tire a pessoa, espere o próximo da fila subir (ou alguém entrar)
              e monte de novo.
            </p>
          </Faq>
          <Faq q="Não vai rolar o jogo.">
            <p>
              No fim da página do lobby, <strong>Cancelar este lobby</strong>. Só quem criou o lobby ou um admin pode
              cancelar. Avise no grupo.
            </p>
          </Faq>
          <Faq q="O site diz que falta SteamID de alguém.">
            <p>
              Peça para a pessoa abrir o perfil e colar o SteamID64 (o passo a passo está na Ajuda). Depois toque em
              Partida liberada de novo (ou Reenviar ao servidor, se já liberou).
            </p>
          </Faq>
          <Faq q="Jogador caiu no meio do jogo.">
            <p>
              Ele usa o mesmo botão PARTIDA LIBERADA na página da partida para voltar. No servidor dá para pausar com{" "}
              <code className="text-amber-300">.pause</code> e voltar com{" "}
              <code className="text-amber-300">.unpause</code> (os dois times precisam despausar).
            </p>
          </Faq>
        </div>
      </HelpSection>
    </div>
  );
}
