import type { ReactNode } from "react";
import { FundoMapas } from "@/app/lobbies/fundo-mapas";
import { cenarioDaVez } from "@/app/lobbies/fundos";
import { ICON, METAL } from "@/components/achievements";
import { Faq } from "@/components/help";
import { Icon, type IconName } from "@/components/icons";
import { InstallAppButton } from "@/components/install-app";
import { CartazRogue } from "@/components/rogue";
import { ButtonLink, buttonClass } from "@/components/ui";
import { ACHIEVEMENTS } from "@/lib/achievements";
import { LEMA } from "@/lib/marca";
import { BarraAcesso } from "./barra-acesso";
import { BotaoAcesso } from "./botao-acesso";
import { CartaoAgenda, CartaoMedalhas, CartaoRp } from "./cartoes";
import { Mira } from "./mira";
import { NoiteDeMix } from "./noite-de-mix";
import { LinkTrecho } from "./rolar";
import { Valores } from "./valores";

/** Verdades do produto, e não números da comunidade: quem chega pode conferir na demonstração. */
const FATOS = [
  ["126", "divisões de time testadas para achar a mais justa"],
  ["10", "mapas no veto, com tempo para cada jogada"],
  ["0", "senhas da Steam pedidas, em momento nenhum"],
] as const;

const COMPARA = [
  ["Enquete no grupo, e na hora ninguém sabe quem vem", "Agenda por horário e presença confirmada antes de começar"],
  ["Times no olho, 13 a 2 e metade da galera desanimada", "Times montados pelo nível de cada um"],
  ["Vinte minutos discutindo qual mapa jogar", "Veto ao vivo entre os capitães, com relógio"],
  ["O placar some no meio das figurinhas", "Placar, estatísticas e RP guardados no seu perfil"],
] as const;

const PASSOS: { icone: IconName; titulo: string; texto: string }[] = [
  { icone: "ingresso", titulo: "Peça acesso", texto: "Só nick e e-mail. Leva menos de um minuto." },
  { icone: "escudo", titulo: "Um admin aprova", texto: "Uma pessoa da Resenha olha o pedido e o link para criar sua senha chega no e-mail." },
  { icone: "mira", titulo: "Cole seu SteamID64", texto: "É um número público, só para o servidor reconhecer você. Tem guia para achar." },
  { icone: "gente", titulo: "Entre no lobby", texto: "Escolha o horário, confirme presença e jogue." },
];

const NO_BOLSO: [IconName, string][] = [
  ["raio", "O sininho avisa quando o lobby abre e quando a partida é liberada"],
  ["compartilha", "O resultado vira imagem pronta para mandar no grupo"],
  ["baixa", "Instala no celular e no computador, sem loja de aplicativos"],
];

/** As duas metades do lema, e o que cada uma quer dizer aqui dentro. */
const LADOS: { metade: string; itens: [IconName, string][] }[] = [
  {
    metade: "Onde a competitividade",
    itens: [
      ["mira", "Partida organizada, com times equilibrados"],
      ["trofeu", "Ranking, Rating e estatísticas de cada jogo"],
      ["raio", "Evolução sua e do time, partida a partida"],
    ],
  },
  {
    metade: "encontra a comunidade",
    itens: [
      ["gente", "Respeito com quem está dos dois lados"],
      ["ok", "Amizade que continua depois do gg"],
      ["ingresso", "Lugar para quem está começando"],
    ],
  },
];

const MEDALHAS = ["estreia", "em-chamas", "zebra", "mvp", "ace", "campeao"].map((code) => {
  const { title, description } = ACHIEVEMENTS.find((a) => a.code === code)!;
  return { code, title, description, icon: ICON[code], metal: METAL[code] };
});

function Titulo({ id, titulo, children }: { id: string; titulo: string; children?: ReactNode }) {
  return (
    <div className="max-w-2xl">
      <h2 id={id} className="text-[2rem] leading-[1.05] font-bold text-balance text-cream sm:text-heroi">
        {titulo}
      </h2>
      {children && <p className="mt-3 text-base text-pretty text-zinc-300 sm:text-lg">{children}</p>}
    </div>
  );
}

/**
 * Página inicial de quem ainda não entrou: apresenta a plataforma e leva para o pedido de acesso.
 * A ordem é promessa, demonstração, diferença, detalhes, comunidade, passos, dúvidas e convite.
 */
export function Chegada() {
  return (
    <div className="chegada ambiente ambiente-mapas">
      <FundoMapas inicio={cenarioDaVez()} enquanto="abertura" />

      {/* O Ø bate grande e assenta: o corte é na beira da tela, para esse instante não alargar a página. */}
      <section
        id="abertura"
        className="-mx-4 grid items-center overflow-x-clip px-4 gap-6 pb-12 md:min-h-[calc(100dvh-9rem)] md:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)] md:gap-10 md:pb-16"
      >
        <div className="stagger flex flex-col items-center text-center md:items-start md:text-left">
          <h1 className="text-[2.75rem] leading-[0.95] font-extrabold text-balance sm:text-6xl lg:text-8xl">
            Chega de mix bagunçado
          </h1>
          <p className="mt-4 max-w-lg text-base text-balance text-zinc-100 drop-shadow-[0_1px_8px_rgb(0_0_0/0.9)] sm:text-lg">
            Aqui a competitividade encontra a comunidade: times equilibrados, veto de mapas ao vivo e cada placar guardado. Você só
            entra e joga.
          </p>
          <div className="mt-6 flex w-full flex-col gap-3 sm:w-auto sm:flex-row md:max-lg:flex-col">
            <BotaoAcesso size="lg" />
            <LinkTrecho para="experimente" className={buttonClass("secundario", "lg")}>
              Testar sem conta
            </LinkTrecho>
          </div>
          <p className="mt-4 text-sm text-zinc-200 drop-shadow-[0_1px_6px_rgb(0_0_0/0.9)]">Hoje é de graça. Um admin aprova cada pedido.</p>
        </div>
        <Mira trecho="abertura" className="mx-auto w-[58vw] max-w-[250px] max-md:-order-1 md:w-full md:max-w-[540px]">
          <CartazRogue sizes="(min-width: 768px) 540px, 64vw" />
        </Mira>
      </section>

      <div className="chegada-corpo flex flex-col gap-20 pt-10 pb-16 sm:gap-28 sm:pb-24">
        <dl className="grid gap-x-8 gap-y-5 sm:grid-cols-3">
          {FATOS.map(([numero, texto]) => (
            <div key={numero} className="flex items-center gap-4 sm:flex-col sm:items-start sm:gap-1">
              <dd className="w-20 shrink-0 font-display text-5xl leading-none font-extrabold text-amber-400 tabular-nums sm:w-auto sm:text-6xl">{numero}</dd>
              <dt className="order-last max-w-64 text-sm text-zinc-300 sm:text-base">{texto}</dt>
            </div>
          ))}
        </dl>

        <section id="experimente" aria-labelledby="t-experimente" className="flex outline-none flex-col gap-6 sm:gap-8">
          <Titulo id="t-experimente" titulo="Jogue uma noite de mix aqui mesmo">
            Do lobby ao placar em menos de um minuto. Os jogadores são de mentira; a conta dos times e do RP é a mesma do site.
          </Titulo>
          <NoiteDeMix />
        </section>

        <section aria-labelledby="t-diferenca" className="flex flex-col gap-6 sm:gap-8">
          <Titulo id="t-diferenca" titulo="Você já viveu essa noite" />
          <ul className="flex flex-col gap-3">
            {COMPARA.map(([antes, depois]) => (
              <li key={antes} className="painel grid overflow-hidden sm:grid-cols-2">
                <p className="flex items-start gap-3 p-4 text-zinc-400 sm:p-5">
                  <Icon name="x" className="mt-0.5 size-5 text-ruim" />
                  <span>
                    <span className="sr-only">No improviso: </span>
                    {antes}
                  </span>
                </p>
                <p className="flex items-start gap-3 varre border-t border-zinc-700 bg-amber-500/8 p-4 font-medium text-cream sm:border-t-0 sm:border-l sm:p-5">
                  <Icon name="ok" className="mt-0.5 size-5 text-ok" />
                  <span>
                    <span className="sr-only">Na Resenha: </span>
                    {depois}
                  </span>
                </p>
              </li>
            ))}
          </ul>
        </section>

        <section id="detalhes" aria-labelledby="t-detalhes" className="flex outline-none flex-col gap-6 sm:gap-8">
          <Titulo id="t-detalhes" titulo="Cada partida conta">Mexa nos cartões. É assim que funciona lá dentro.</Titulo>
          <div className="grid gap-4 md:grid-cols-12">
            <CartaoRp className="md:col-span-7" />
            <CartaoAgenda className="md:col-span-5" />
            <section className="painel flex flex-col gap-4 p-4 sm:p-6 md:col-span-5">
              <h3 className="font-display text-2xl leading-tight font-bold text-cream uppercase">Leve no bolso</h3>
              <ul className="flex flex-col gap-4 text-zinc-300">
                {NO_BOLSO.map(([icone, texto]) => (
                  <li key={icone} className="flex items-start gap-3">
                    <Icon name={icone} className="mt-0.5 size-5 text-amber-400" />
                    {texto}
                  </li>
                ))}
              </ul>
              <InstallAppButton className={`${buttonClass("secundario")} mt-auto self-start`} />
            </section>
            <CartaoMedalhas medalhas={MEDALHAS} className="md:col-span-7" />
          </div>
        </section>

        <section id="rogue" aria-labelledby="t-lema" className="overflow-x-clip flex outline-none flex-col gap-6 sm:gap-8">
          <h2 id="t-lema" className="sr-only">
            {LEMA}
          </h2>
          <div className="grid gap-10 md:grid-cols-2 md:gap-0 md:divide-x md:divide-amber-500/50">
            {LADOS.map(({ metade, itens }, i) => (
              <div key={metade} className={i ? "md:pl-10" : "md:pr-10"}>
                {/* O lema é lido inteiro no título escondido; aqui ele aparece em duas metades. */}
                <p aria-hidden className={`encontra font-display text-[2rem] leading-[1.05] font-bold text-balance uppercase sm:text-heroi ${i ? "text-amber-400 [--de:1.5rem] md:[--de:4rem]" : "text-cream [--de:-1.5rem] md:[--de:-4rem]"}`}>
                  {metade}
                </p>
                <ul className="mt-5 flex flex-col gap-3 text-base text-zinc-300 sm:text-lg">
                  {itens.map(([icone, texto]) => (
                    <li key={texto} className="flex items-start gap-3">
                      <Icon name={icone} className="mt-0.5 size-5 text-amber-400 sm:mt-1" />
                      {texto}
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
          <p className="max-w-3xl text-lg text-pretty text-zinc-100 sm:text-xl">
            Queira vencer, subir no ranking e jogar cada vez melhor. Ninguém precisa abrir mão do respeito, das amizades e da
            diversão para isso.
          </p>
          <section aria-labelledby="t-rogue" className="flex flex-col gap-4">
            <h3 id="t-rogue" className="font-display text-2xl leading-tight font-bold text-cream uppercase">O que é ser RØGUE</h3>
            <p className="-mt-2 text-base text-zinc-300">Toque em cada letra.</p>
            <Valores />
          </section>
        </section>

        <section aria-labelledby="t-passos" className="flex flex-col gap-6 sm:gap-8">
          <Titulo id="t-passos" titulo="Do pedido ao primeiro round" />
          <ol className="grid gap-x-6 gap-y-6 sm:grid-cols-2 lg:grid-cols-4">
            {PASSOS.map((p, i) => (
              <li key={p.titulo} className="risca relative flex gap-4 pt-4.5 before:absolute before:inset-x-0 before:top-0 before:h-0.5 before:origin-left before:bg-amber-500/50 lg:flex-col lg:gap-3">
                <Icon name={p.icone} className="size-8 text-amber-400" />
                <div>
                  <h3 className="font-display text-xl leading-tight font-bold text-cream uppercase">
                    {i + 1}. {p.titulo}
                  </h3>
                  <p className="mt-1 text-sm text-pretty text-zinc-300">{p.texto}</p>
                </div>
              </li>
            ))}
          </ol>
        </section>

        <section id="duvidas" aria-labelledby="t-duvidas" className="grid outline-none gap-6 md:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] md:gap-10">
          <Titulo id="t-duvidas" titulo="Antes de você perguntar" />
          <div className="flex flex-col gap-2">
            <Faq q="Preciso pagar alguma coisa?">
              <p>Não. Hoje, entrar na Resenha e jogar os mixes não custa nada.</p>
            </Faq>
            <Faq q="O que eu preciso para jogar? Roda no meu PC?">
              <p>
                O HUB abre no navegador, no celular ou no computador, sem instalar nada. Se quiser, ele também vira app. Se o CS2
                roda na sua máquina, você está pronto.
              </p>
              <ul className="list-disc pl-5">
                <li>Navegador atualizado</li>
                <li>CS2 na Steam e o seu SteamID64, para entrar nas partidas</li>
                <li>TeamSpeak, para a call com o time</li>
              </ul>
            </Faq>
            <Faq q="Vocês pedem minha senha da Steam?">
              <p>
                Nunca. A conta daqui é só e-mail e uma senha que você cria. Da Steam, usamos o SteamID64, um número público que
                o servidor precisa para reconhecer você.
              </p>
            </Faq>
            <Faq q="Sou iniciante. Vou passar vergonha?">
              <p>Os times são montados pelo nível de cada um, então quem está começando joga ao lado de quem carrega. E zerø toxicidade é regra.</p>
            </Faq>
            <Faq q="Preciso levar um time fechado?">
              <p>Não. Entre sozinho no lobby e o site monta os dois times quando os 10 confirmarem.</p>
            </Faq>
            <Faq q="Quem vê meu e-mail?">
              <p>Só os admins. Para o resto da galera aparece o seu nick, e você pode excluir a conta quando quiser.</p>
            </Faq>
          </div>
        </section>

        <section id="convite" aria-labelledby="t-convite" className="painel-destaque overflow-hidden px-4 py-12 text-center sm:px-6 sm:py-20">
          <span aria-hidden className="assenta absolute inset-0 bg-[url(/maps/fundo/jogo-banana.webp)] bg-cover bg-center opacity-25" />
          <div className="relative flex flex-col items-center gap-4">
            <h2 id="t-convite" className="text-[2.75rem] leading-none font-extrabold text-cream sm:text-7xl">
              Só falta você
            </h2>
            {/* Nove vagas ocupadas e a sua: enche com o mouse, o foco ou o toque no botão. */}
            <span aria-hidden className="flex w-full max-w-72 gap-1.5 sm:max-w-96">
              {Array.from({ length: 10 }, (_, i) => (
                <span key={i} className={`h-4 flex-1 -skew-x-20 overflow-hidden rounded-[2px] ${i < 9 ? "bg-linear-to-b from-amber-300 to-amber-500" : "outline-2 -outline-offset-2 outline-amber-400 outline-dashed"}`}>
                  {i === 9 && <span className="convite-vaga block size-full bg-linear-to-b from-amber-300 to-amber-500" />}
                </span>
              ))}
            </span>
            <p className="max-w-md text-base text-pretty text-zinc-100 sm:text-lg">Peça acesso agora e entre no próximo lobby com a gente.</p>
            <BotaoAcesso size="lg" className="mt-2 max-sm:w-full" />
            <ButtonLink href="/login" variant="leve">
              Já tenho conta
            </ButtonLink>
          </div>
        </section>
      </div>
      <BarraAcesso />
    </div>
  );
}
