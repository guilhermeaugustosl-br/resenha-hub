import Link from "next/link";
import { InstallAppButton } from "@/components/install-app";
import { TourList } from "@/components/help-menu";
import { Faq, HelpSection, Steps, SteamIdGuide, Tip } from "@/components/help";
import { TeamspeakGuide } from "@/components/teamspeak-guide";
import { getDb } from "@/db";
import { getCurrentPlayer } from "@/lib/auth";
import { COMMITMENT } from "@/lib/commitment";
import type { AnyDb } from "@/lib/lobby-db";
import { hasRole } from "@/lib/permissions";
import { rpDiff } from "@/lib/balance";
import { tsServer } from "@/lib/teamspeak-db";

export const metadata = { title: "Ajuda · RESENHA HUB" };


const sections = [
  ["comecar", "Primeiros passos"],
  ["app", "Instalar o app"],
  ["steamid", "SteamID64"],
  ["teamspeak", "TeamSpeak"],
  ["lobby", "Entrar num lobby"],
  ["presenca", "Horário e presença"],
  ["comprometimento", "Nível de Comprometimento"],
  ["conectar", "Entrar no servidor"],
  ["partida", "Durante a partida"],
  ["ranking", "RP e ranking"],
  ["mais", "Avisos, treino e temporadas"],
  ["regras", "Regras da Resenha"],
  ["duvidas", "Dúvidas comuns"],
] as const;

/** A página é pública e passa pelo build, que não tem banco: qualquer falha só esconde a seção. */
const hasTeamspeak = async () => {
  try {
    return !!(await tsServer(getDb() as AnyDb));
  } catch {
    return false;
  }
};

export default async function HelpPage() {
  const me = await getCurrentPlayer().catch(() => null);
  const ts = await hasTeamspeak();
  const organizer = me && hasRole(me.role, "organizer");

  return (
    <div className="flex flex-col gap-10">
      <header className="flex flex-col gap-3">
        <h1 className="text-3xl font-bold">Ajuda</h1>
        <p className="text-zinc-400">
          Tudo o que você precisa para jogar o mix da Resenha. Leva 3 minutos.
        </p>
        <nav aria-label="Nesta página" className="flex flex-wrap gap-2">
          {sections.filter(([id]) => ts || id !== "teamspeak").map(([id, label]) => (
            <a
              key={id}
              href={`#${id}`}
              className="rounded-full border border-zinc-800 px-3 py-1 text-xs text-zinc-300 hover:border-amber-500/60 hover:text-amber-300"
            >
              {label}
            </a>
          ))}
          {organizer && (
            <Link
              href="/ajuda/organizadores"
              className="rounded-full border border-amber-600/60 bg-amber-500/10 px-3 py-1 text-xs font-semibold text-amber-300 hover:bg-amber-500/20"
            >
              Guia do organizador
            </Link>
          )}
        </nav>
      </header>

      {me && (
        <HelpSection id="tour" title="Tour guiado">
          <p className="text-zinc-300">
            Prefere ver na prática? Escolha um tour e o site te mostra na própria tela. Ele também fica no botão{" "}
            <strong>?</strong> do topo.
          </p>
          <TourList role={me.role} ts={ts} />
        </HelpSection>
      )}

      <HelpSection id="comecar" title="Primeiros passos">
        <Steps>
          <li>
            Crie sua conta pelo <strong>link de convite</strong> que você recebeu no grupo. Sem convite não tem como
            entrar: é assim que a Resenha fica só entre a gente.
          </li>
          <li>
            No seu <Link href="/perfil" className="text-amber-400 underline">perfil</Link>, preencha o{" "}
            <a href="#steamid" className="text-amber-400 underline">SteamID64</a>. Sem ele o servidor não te reconhece.
          </li>
          {ts && (
            <li>
              Ligue seu <a href="#teamspeak" className="text-amber-400 underline">TeamSpeak</a>, para o site te levar
              sozinho ao canal do seu time.
            </li>
          )}
          <li>
            Leia as <a href="#regras" className="text-amber-400 underline">regras</a>.
          </li>
          <li>
            Abra <Link href="/lobbies" className="text-amber-400 underline">Lobbies</Link> e entre no próximo jogo.
          </li>
        </Steps>
        <p className="text-sm text-zinc-400">
          Seu e-mail fica só com a gente: ninguém da comunidade vê. Para entrar de novo, use{" "}
          <strong>Entrar</strong> com e-mail e senha.
        </p>
      </HelpSection>

      <HelpSection id="app" title="Instalar o app">
        <p className="text-zinc-300">
          A Resenha vira app no celular (ícone na tela inicial, abre em tela cheia) e programa no computador (janela
          própria, atalho na área de trabalho). Não ocupa espaço e se atualiza sozinho.
        </p>
        <InstallAppButton className="btn flex min-h-11 w-fit items-center gap-2 rounded-lg bg-amber-500 px-4 font-display font-bold uppercase tracking-wider text-zinc-950 hover:bg-amber-400" />
        <Faq q="O botão não aparece">
          Ou o app já está instalado (você está nele agora), ou o navegador não deixa instalar. No iPhone use o Safari:
          Compartilhar &gt; Adicionar à Tela de Início. No Android use o Chrome: três pontinhos &gt; Instalar app. No PC
          use Chrome ou Edge.
        </Faq>
      </HelpSection>

      <HelpSection id="steamid" title="Como achar o SteamID64">
        <SteamIdGuide />
      </HelpSection>

      {ts && (
        <HelpSection id="teamspeak" title="Ligar o TeamSpeak">
          <TeamspeakGuide />
        </HelpSection>
      )}

      <HelpSection id="lobby" title="Entrar num lobby">
        <Steps>
          <li>
            Em <strong>Lobbies</strong> aparecem os jogos abertos, com dia, hora e formato (MD1 ou MD3).
          </li>
          <li>
            Abra o lobby e toque em <strong>Entrar no lobby</strong>. Se as 10 vagas já foram, o botão vira{" "}
            <strong>Entrar na fila de espera</strong>. Sem o <strong>SteamID64</strong> no perfil o botão não aparece:
            cadastre ele antes, senão o servidor te barra.
          </li>
          <li>Se alguém sair, o primeiro da fila sobe sozinho para a vaga. A tela atualiza sozinha.</li>
          <li>
            Não vai dar? Toque em <strong>Sair do lobby</strong> o quanto antes para liberar a vaga para quem está na
            fila.
          </li>
        </Steps>
        <Tip>
          Quando o organizador clica em <strong>Montar times</strong>, a lista trava: ninguém entra nem sai mais. Se der
          problema depois disso, chame o organizador no grupo.
        </Tip>
      </HelpSection>

      <HelpSection id="presenca" title="Horário e presença">
        <p className="text-sm text-zinc-300">
          Entrar no lobby é um compromisso com outros 9. Esteja com o CS2 aberto uns <strong>10 minutos antes</strong>{" "}
          do horário marcado. Se for atrasar, avise no grupo.
        </p>
        <p className="text-sm text-zinc-300">
          <strong>Check-in:</strong> quando o lobby lota (ou 15 minutos antes do horário marcado), aparece o botão{" "}
          <strong>Estou pronto</strong>. Você tem 5 minutos para tocar nele. Quem não confirmar a tempo sai do lobby, o
          primeiro da fila entra no lugar e você perde pontos de{" "}
          <a href="#comprometimento" className="text-amber-400 underline">
            comprometimento
          </a>
          . Ninguém é suspenso.
        </p>
      </HelpSection>

      <HelpSection id="comprometimento" title="Nível de Comprometimento">
        <p className="text-sm text-zinc-300">
          A Resenha é entre amigos e todo mundo ajuda a pagar o servidor, então aqui não tem advertência nem suspensão.
          Quem marca e não aparece perde pontos de comprometimento, e isso pesa no RP.
        </p>
        <Steps>
          <li>
            Todo mundo começa com <strong>{COMMITMENT.max}</strong>.
          </li>
          <li>
            Não confirmou presença no check-in: <strong>−{COMMITMENT.noShow}</strong>. Abandonou a partida (o
            organizador registra): <strong>−{COMMITMENT.abandon}</strong>.
          </li>
          <li>
            Cada partida valendo jogada até o fim devolve <strong>+{COMMITMENT.recoverPerMatch}</strong>, até voltar a{" "}
            {COMMITMENT.max}.
          </li>
          <li>
            Cada ponto abaixo de {COMMITMENT.max} tira {rpDiff(COMMITMENT.ratingPerPoint)} do RP que aparece no
            ranking e no perfil. Uma falta no check-in custa{" "}
            {rpDiff(COMMITMENT.noShow * COMMITMENT.ratingPerPoint)} RP; um abandono,{" "}
            {rpDiff(COMMITMENT.abandon * COMMITMENT.ratingPerPoint)} RP.
          </li>
          <li>
            Os times continuam sendo montados pelo seu nível de jogo, sem o desconto, para as partidas seguirem
            equilibradas.
          </li>
          <li>Treino não tira nem devolve pontos. Sair do lobby antes do check-in também não tira nada.</li>
          <li>Teve um motivo (caiu a luz, avisou no grupo)? O organizador pode anular a falta.</li>
        </Steps>
      </HelpSection>

      <HelpSection id="conectar" title="Entrar no servidor">
        <p className="text-sm text-zinc-300">
          Quando o organizador libera a partida, o lobby vira a <strong>página da partida</strong> (o sininho avisa).
        </p>
        <Steps>
          <li>
            Toque em <strong>PARTIDA LIBERADA</strong>: a Steam abre o CS2 já entrando no servidor, no seu time. Faça
            isso no PC onde você joga. A página mostra &ldquo;Conectado&rdquo; quando o servidor confirma.
          </li>
          <li>
            Se não abrir, toque em <strong>Copiar</strong>, abra o console do CS2 (tecla <kbd>&apos;</kbd> ou{" "}
            <kbd>~</kbd>), cole e aperte Enter.
          </li>
          <li>
            Console não abre? No CS2: Configurações › Jogo › <strong>Ativar console do desenvolvedor</strong> = Sim.
          </li>
        </Steps>
        <Tip>
          Não repasse o endereço do servidor para quem não está na partida. O servidor só aceita os 10 da lista, pelo
          SteamID.
        </Tip>
      </HelpSection>

      <HelpSection id="partida" title="Durante a partida">
        <Steps>
          <li>
            <strong>Times:</strong> o site monta os dois times mais equilibrados pelo nível de cada um (calculado pelas vitórias e derrotas contra cada time), ou os capitães
            escolhem um por vez no <strong>draft</strong> (par ou ímpar decide quem começa).
          </li>
          <li>
            <strong>Mapas:</strong> os capitães fazem o veto pelo site (MD1: banem até sobrar 1; MD3: ban, ban, pick,
            pick, ban, ban e o que sobra é o desempate). O organizador também pode sortear os mapas.
          </li>
          <li>
            <strong>No servidor:</strong> fica no aquecimento, sem contagem, até todo mundo digitar{" "}
            <code className="text-amber-300">.ready</code> no chat. Depois vem a partida (ou o round faca, se o lado não
            foi escolhido no veto). A página da partida mostra placar, quem está conectado e os eventos.
          </li>
          <li>
            <strong>Fim:</strong> placar e estatísticas voltam para o site sozinhos. Se algo falhar, o organizador
            lança o placar na mão.
          </li>
        </Steps>
        <p className="text-sm text-zinc-400">
          Caiu a conexão? Use o mesmo botão PARTIDA LIBERADA de novo. Se travar de vez, avise no chat do jogo e no grupo: o
          organizador pode pausar.
        </p>
      </HelpSection>

      <HelpSection id="ranking" title="RP e ranking">
        <p className="text-sm text-zinc-300">
          Cada jogador tem RP (Resenha Points). Todo mundo começa com 1000. Cada vitória vale <strong>+30</strong> e cada
          derrota <strong>−25</strong>, ajustados pelo seu Rating na partida: na vitória, de +10 (Rating 0,50 ou menos) a +50
          (Rating 1,50 ou mais); na derrota, de −35 a −15. Sem Rating que conte (sem stats, menos da metade dos rounds,
          rendição ou W.O.), vale o fixo. O <Link href="/ranking" className="text-amber-400 underline">Ranking</Link> mostra todo mundo
          que já jogou.
        </p>
        <p className="text-sm text-zinc-400">
          O nível inicial (1 a 10) é só um ponto de partida para os primeiros times não saírem desequilibrados.
        </p>
        <p className="text-sm text-zinc-400">
          A vitória é o que mais conta. O <strong>Rating</strong> da partida (1,00 é a média) ajusta até 20 RP na vitória e
          até 10 na derrota. Na página da partida o Rating aparece por cor: <span className="text-red-400">Ruim</span> (até 0,89),
          Ok (0,9 a 1,29), <span className="text-emerald-400">Bom</span> (1,3 a 1,79) e{" "}
          <span className="text-orange-400">Alto impacto ★</span> (1,8 ou mais). Ele junta abates,
          sobrevivência e rounds com multi-kill (a base do HLTV 1.0) com dano por round, assistências e MVPs de round,
          cada um comparado com a média da galera. Assim quem ajuda com flash, dano e assistência também é valorizado.
        </p>
        <p className="text-sm text-zinc-400">
          O <strong>Rating médio</strong> do perfil e do ranking é a média das suas últimas 20 partidas válidas,
          pesada pelos rounds que você jogou. Partida válida: completa (todas as stats do servidor e fim normal) e
          com pelo menos metade dos rounds jogados por você. O destaque
          “Maior Rating” do ranking só considera quem tem 5 ou mais partidas válidas. A <strong>forma recente</strong> é a mesma conta nas últimas 5. Rendição e
          W.O. mostram Rating e MVP estimados, que não contam. Nas partidas que chegaram sem os multi-kills (13 e 14/12), eles
          são estimados pelos abates por round e a partida conta.
        </p>
      </HelpSection>

      <HelpSection id="mais" title="Avisos, treino e temporadas">
        <Steps>
          <li>
            <strong>Sininho:</strong> o sino no topo avisa quando abre lobby, quando você sobe da fila para a vaga,
            quando começa o check-in, quando os times saem e quando acaba a partida. Os avisos ficam em{" "}
            <Link href="/avisos" className="text-amber-400 underline">Avisos</Link> por 30 dias.
          </li>
          <li>
            <strong>Como app:</strong> no celular, abra o site e use <strong>Adicionar à tela inicial</strong> (no
            iPhone, pelo botão Compartilhar do Safari). Ele abre como um app, sem a barra do navegador.
          </li>
          <li>
            <strong>Veto com tempo:</strong> o organizador pode ligar um relógio por jogada. Se o tempo do capitão
            acabar, o site bane (ou escolhe o lado) sozinho, no sorteio. A primeira jogada ganha 1 minuto a mais.
          </li>
          <li>
            <strong>Treino:</strong> lobby com o selo <strong>Treino</strong> é só para jogar. Não mexe no RP, no
            ranking, na temporada, nas conquistas e não mexe no comprometimento.
          </li>
          <li>
            <strong>Temporadas e conquistas:</strong> cada{" "}
            <Link href="/temporadas" className="text-amber-400 underline">temporada</Link> tem a sua tabela, que
            começa do zero. As <Link href="/conquistas" className="text-amber-400 underline">conquistas</Link> são
            medalhas por marcos: primeira vitória, sequência de vitórias, MVP e outras.
          </li>
          <li>
            <strong>Faceit e Premier:</strong> com o SteamID no perfil, o site mostra seu level da Faceit e seus pontos
            do Premier, quando dá para ver. É só para mostrar: não entra no cálculo dos times.
          </li>
        </Steps>
      </HelpSection>

      <HelpSection id="regras" title="Regras da Resenha">
        <p className="self-start rounded-full border border-amber-600/60 bg-amber-500/10 px-3 py-0.5 text-xs font-bold uppercase tracking-wider text-amber-300">
          Rascunho · em revisão pela administração
        </p>
        <ol className="flex list-decimal flex-col gap-2 pl-5 text-sm leading-relaxed text-zinc-300 marker:font-bold marker:text-amber-500">
          <li>
            <strong>Respeito acima de tudo.</strong> Zoeira faz parte, ofensa pessoal não. Racismo, homofobia, machismo
            ou qualquer preconceito é expulsão na hora.
          </li>
          <li>
            <strong>Zero trapaça.</strong> Cheat, script, macro, config proibida ou bug abusado: banimento permanente,
            sem segunda chance.
          </li>
          <li>
            <strong>Uma pessoa, uma conta.</strong> Jogue só com a sua conta da Steam e a sua conta do site. Nada de
            smurf ou de jogar no lugar de outro.
          </li>
          <li>
            <strong>Compromisso com o horário.</strong> Entrou no lobby, aparece. Não vai dar? Sai do lobby com
            antecedência. Faltar sem avisar tira pontos de comprometimento e baixa o seu RP.
          </li>
          <li>
            <strong>Não abandone a partida.</strong> Sair no meio sem motivo prejudica 9 pessoas. Caiu? Volte assim que
            puder e avise.
          </li>
          <li>
            <strong>Nada de ghosting.</strong> Não assista stream ou ouça call do time adversário durante o jogo.
          </li>
          <li>
            <strong>Jogue para ganhar.</strong> Entregar round, trollar ou sabotar o próprio time é caso para a administração.
          </li>
          <li>
            <strong>Servidor é só para quem está jogando.</strong> Não repasse IP e senha.
          </li>
          <li>
            <strong>O organizador decide.</strong> Pausas, trocas e problemas no jogo: a palavra final é do organizador
            do lobby. Discordou? Converse com a administração depois, no privado.
          </li>
          <li>
            <strong>Problemas se resolvem com a administração.</strong> Denúncias com print ou clipe ajudam muito.
          </li>
        </ol>
        <p className="text-sm text-zinc-400">
          Falta e abandono só mexem no comprometimento. Casos graves (trapaça, preconceito) a administração resolve e podem tirar a pessoa da Resenha.
        </p>
      </HelpSection>

      <HelpSection id="duvidas" title="Dúvidas comuns">
        <div className="flex flex-col gap-2">
          <Faq q="Preciso entrar com a Steam no site?">
            <p>
              Não. O site usa só e-mail e senha. A gente nunca pede login, senha ou código da Steam. O SteamID64 é um
              número público, não dá acesso à sua conta.
            </p>
          </Faq>
          <Faq q="Esqueci minha senha. E agora?">
            <p>
              Na tela de login, toque em{" "}
              <Link href="/esqueci-senha" className="text-amber-400 underline">
                Esqueci minha senha
              </Link>{" "}
              e digite seu e-mail. Chega um link para criar uma senha nova. Se o e-mail não chegar (olhe o spam), fale
              com um admin no grupo do WhatsApp.
            </p>
          </Faq>
          <Faq q="Posso trocar meu nick?">
            <p>
              Pode, no seu <Link href="/perfil" className="text-amber-400 underline">perfil</Link>. Ele aparece nos
              lobbies e no ranking. Não pode repetir o nick de outra pessoa.
            </p>
          </Faq>
          <Faq q="Apareceu “Esse SteamID já está em outro perfil”.">
            <p>
              Cada conta da Steam só pode estar ligada a um perfil. Confira se copiou o número certo. Se for o seu
              mesmo, fale com um admin.
            </p>
          </Faq>
          <Faq q="Entrei no servidor e fui expulso.">
            <p>
              O servidor só aceita os 10 jogadores da partida, pelo SteamID. Confira se o SteamID64 no seu perfil está
              certo e se você está mesmo na lista do lobby (não na fila de espera). Se a página da partida avisar que o
              servidor está com outra partida carregada, avise o organizador: ele usa Reenviar ao servidor.
            </p>
          </Faq>
          <Faq q="O botão PARTIDA LIBERADA não abre o jogo.">
            <p>
              Ele precisa da Steam instalada no aparelho. No celular não vai abrir o jogo: use no PC. Se mesmo assim não
              abrir, copie o comando e cole no console do CS2.
            </p>
          </Faq>
          <Faq q="Por que os times ficaram assim?">
            <p>
              O site testa as divisões possíveis e escolhe a mais equilibrada pelo RP de cada um. A porcentagem ao
              lado de cada time é a chance estimada de vitória. O organizador pode trocar jogadores se precisar.
            </p>
          </Faq>
          <Faq q="Quem pode criar lobby?">
            <p>Só organizadores e admins. Se quiser organizar jogos, fale com a administração.</p>
          </Faq>
          <Faq q="Meu level da Faceit ou o Premier não aparece.">
            <p>
              Confira o SteamID64 no perfil. A Faceit precisa estar ligada a essa mesma conta da Steam. O Premier vem
              do Leetify (leetify.com): ele só aparece se você tem conta lá, entrando com a Steam no site deles.
            </p>
          </Faq>
          <Faq q="Achei um erro no site.">
            <p>
              Manda no grupo com um print e o que você estava fazendo. O site está em beta: cada aviso ajuda.
            </p>
          </Faq>
        </div>
      </HelpSection>
    </div>
  );
}
