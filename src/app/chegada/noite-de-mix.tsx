"use client";

import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { Delta, ResultMark, Score } from "@/components/data";
import { Icon } from "@/components/icons";
import { SlotsBar } from "@/components/lobby-card";
import { mapArtStyle } from "@/components/map-art";
import { PlayerAvatar } from "@/components/player-avatar";
import { RatingBadge } from "@/components/rating-badge";
import { Badge, Button } from "@/components/ui";
import { balanceTeams, displayRating, toRp, type Skill, type Split } from "@/lib/balance";
import { rpDelta } from "@/lib/rp-fixo";
import { BotaoAcesso } from "./botao-acesso";
import { Trilho } from "./trilho";

const EU = "Você";
const SIGMA = 4;
/** Jogadores de mentira, do iniciante ao que carrega. */
const GALERA: Skill[] = (
  [
    [EU, 22],
    ["Cafezinho", 31],
    ["Tijolo", 27],
    ["Pipoca", 25],
    ["Banguela", 24],
    ["Xablau", 21],
    ["Farofa", 19],
    ["Marmita", 18],
    ["Soneca", 15],
    ["Paçoca", 12],
  ] as const
).map(([id, mu]) => ({ id, mu, sigma: SIGMA }));

const rp = (id: string) => {
  const p = GALERA.find((g) => g.id === id)!;
  return toRp(displayRating(p.mu, p.sigma));
};
const media = (time: string[]) => Math.round(time.reduce((soma, id) => soma + rp(id), 0) / time.length);
const milhar = (n: number) => n.toLocaleString("pt-BR");

/** Seis mapas, para a demonstração acabar em três toques. */
const MAPAS = ["Mirage", "Inferno", "Dust II", "Nuke", "Ancient", "Overpass"];
const VEZ_DO_OUTRO = 900;

const ETAPAS = ["Lobby", "Times", "Veto", "Placar"] as const;
const RATING = 1.24;

/** Dois times com o meu primeiro, pelo mesmo sorteio que o site usa. */
function sorteia(): Split {
  const s = balanceTeams(GALERA);
  return s.teamA.includes(EU) ? s : { teamA: s.teamB, teamB: s.teamA, winA: 1 - s.winA };
}

/** Uma noite de mix para jogar sem conta: pegar a vaga, sortear os times, vetar o mapa e ver o placar. */
export function NoiteDeMix() {
  const [etapa, setEtapa] = useState(0);
  /** De que lado a etapa chega: avançar vem da direita, voltar vem da esquerda. */
  const [lado, setLado] = useState(1);
  const [sorteios, setSorteios] = useState(0);
  const [entrei, setEntrei] = useState(false);
  const [times, setTimes] = useState<Split | null>(null);
  const [banidos, setBanidos] = useState<{ mapa: string; meu: boolean }[]>([]);
  const titulo = useRef<HTMLHeadingElement>(null);

  const livres = MAPAS.filter((m) => !banidos.some((b) => b.mapa === m));
  const decidido = livres.length === 1 ? livres[0] : null;
  const minhaVez = !decidido && banidos.length % 2 === 0;

  // O outro capitão responde sozinho, com uma pausa para dar tempo de ver.
  useEffect(() => {
    if (minhaVez || decidido) return;
    const timer = setTimeout(
      () =>
        setBanidos((b) => {
          const sobra = MAPAS.filter((m) => !b.some((x) => x.mapa === m));
          return b.length % 2 === 1 ? [...b, { mapa: sobra[Math.floor(Math.random() * sobra.length)], meu: false }] : b;
        }),
      VEZ_DO_OUTRO,
    );
    return () => clearTimeout(timer);
  }, [minhaVez, decidido]);

  /** Dá para pular direto para qualquer etapa: o que faltou das anteriores se resolve sozinho. */
  function vai(para: number) {
    if (para > 0) setEntrei(true);
    if (para > 0 && !times) setTimes(sorteia());
    if (para === 3 && !decidido) setBanidos(MAPAS.slice(1).map((mapa, i) => ({ mapa, meu: i % 2 === 0 })));
    setLado(para < etapa ? -1 : 1);
    setEtapa(para);
    // O botão tocado some com a etapa: o foco segue para o título da próxima.
    requestAnimationFrame(() => titulo.current?.focus());
  }
  function recomeca() {
    setEntrei(false);
    setTimes(null);
    setBanidos([]);
    vai(0);
  }

  const cabeca = (texto: string, apoio: ReactNode) => (
    <div>
      <h3 ref={titulo} tabIndex={-1} className="scroll-mt-40 font-display text-3xl leading-tight font-bold text-cream uppercase outline-none">
        {texto}
      </h3>
      <p aria-live="polite" className="mt-1 text-zinc-300">
        {apoio}
      </p>
    </div>
  );

  return (
    <div data-sem-surgir className="painel overflow-hidden">
      <ol className="relative grid grid-cols-4 border-b border-zinc-700" aria-label="Etapas da demonstração">
        {ETAPAS.map((nome, i) => (
          <li key={nome}>
            <button
              type="button"
              aria-current={i === etapa ? "step" : undefined}
              onClick={() => vai(i)}
              className={`relative flex min-h-14 w-full cursor-pointer items-center justify-center gap-2 font-display text-lg font-bold uppercase -outline-offset-4 transition-colors active:bg-amber-500/20 sm:text-xl ${
                i === etapa ? "bg-amber-500/12 text-amber-300" : i < etapa ? "text-cream hover:text-amber-300" : "text-zinc-400 hover:text-zinc-100"
              }`}
            >
              {i < etapa && <Icon name="ok" className="chega size-4 text-ok max-sm:hidden" />}
              {nome}
            </button>
          </li>
        ))}
        <li aria-hidden className="contents">
          <Trilho opcoes={ETAPAS.length} atual={etapa} />
        </li>
      </ol>

      <div key={etapa} style={{ "--de": `${lado * 28}px` } as CSSProperties} className="do-lado flex min-h-[29rem] flex-col gap-6 p-4 sm:p-8">
        {etapa === 0 && (
          <>
            {cabeca("Mix de hoje, 21h", 
              entrei ? (
                <>
                  <span aria-hidden className="confirmado mr-2 inline-grid size-5 place-items-center rounded-full bg-ok/15 align-[-0.25em] text-ok">
                    <Icon name="ok" className="size-3.5" />
                  </span>
                  Fechou! 10 de 10, já dá para montar os times.
                </>
              ) : (
                "9 de 10 confirmados. Falta um."
              ),
            )}
            <SlotsBar filled={entrei ? 10 : 9} max={10} />
            <ul className="grid grid-cols-2 gap-2 sm:grid-cols-5">
              {[...GALERA.slice(1), GALERA[0]].map(({ id }) =>
                id === EU && !entrei ? (
                  <li key="vaga" className="flex min-h-14 items-center gap-3 rounded-controle border border-dashed border-amber-500 px-3 text-sm text-amber-300">
                    <Icon name="mais" />
                    Vaga livre
                  </li>
                ) : (
                  <li
                    key={id}
                    className={`flex min-h-14 items-center gap-3 rounded-controle border px-3 text-sm font-medium ${
                      id === EU ? "chega border-amber-500 bg-amber-500/15 text-amber-200" : "border-zinc-700 bg-zinc-900 text-zinc-100"
                    }`}
                  >
                    <PlayerAvatar nickname={id} url={null} className={`size-8 text-sm ${id === EU ? "bg-amber-500 text-zinc-950" : "bg-superficie-alta text-cream"}`} />
                    <span className="min-w-0 truncate">{id}</span>
                  </li>
                ),
              )}
            </ul>
            <div className="mt-auto flex">
              {entrei ? (
                <Button key="montar" size="lg" className="chega max-sm:w-full" onClick={() => vai(1)}>
                  Montar os times
                </Button>
              ) : (
                <Button key="vaga" size="lg" className="max-sm:w-full" onClick={() => setEntrei(true)}>
                  Pegar a última vaga
                </Button>
              )}
            </div>
          </>
        )}

        {etapa === 1 && times && (
          <>
            {cabeca(
              "Times equilibrados",
              `Chance de vitória: ${Math.round(times.winA * 100)}% para o seu time, ${100 - Math.round(times.winA * 100)}% para o outro.`,
            )}
            <span aria-hidden className="relative mx-0.5 block h-2.5 -skew-x-20 overflow-hidden rounded-[1px] bg-zinc-500">
              <span
                style={{ transform: `translateX(${(times.winA - 1) * 100}%)` }}
                className="absolute inset-0 border-r-4 border-zinc-900 bg-amber-500 transition-transform duration-300 ease-saida motion-reduce:transition-none"
              />
            </span>
            <div className="grid gap-3 sm:grid-cols-2">
              {[times.teamA, times.teamB].map((time, i) => (
                <div key={i} className={`rounded-controle border ${i === 0 ? "border-amber-500/70 bg-amber-500/8" : "border-zinc-700 bg-zinc-900"}`}>
                  <p className="flex items-baseline justify-between gap-3 border-b border-zinc-700 px-3 py-2 font-display text-lg font-bold uppercase">
                    <span className={i === 0 ? "text-amber-300" : "text-zinc-100"}>{i === 0 ? "Seu time" : "Adversário"}</span>
                    <span className="text-sm text-zinc-300 tabular-nums">média {milhar(media(time))} RP</span>
                  </p>
                  <ul key={time.join()} className="stagger">
                    {[...time]
                      .sort((a, b) => rp(b) - rp(a))
                      .map((id) => (
                        <li key={id} className={`flex items-center justify-between gap-3 px-3 py-1.5 text-sm ${id === EU ? "font-semibold text-amber-200" : "text-zinc-100"}`}>
                          <span className="min-w-0 truncate">{id}</span>
                          <span className="text-zinc-300 tabular-nums">{milhar(rp(id))}</span>
                        </li>
                      ))}
                  </ul>
                </div>
              ))}
            </div>
            <div className="mt-auto flex flex-col gap-3 sm:flex-row">
              <Button size="lg" onClick={() => vai(2)}>
                Ir para o veto
              </Button>
              <Button size="lg" variant="secundario" onClick={() => (setTimes(sorteia()), setSorteios((n) => n + 1))}>
                <Icon key={sorteios} name="dado" className={`size-5 max-[359px]:hidden ${sorteios ? "chega" : ""}`} />
                Sortear de novo
              </Button>
            </div>
          </>
        )}

        {etapa === 2 && (
          <>
            {cabeca(
              decidido ? `Deu ${decidido}` : minhaVez ? "Sua vez: tire um mapa" : "Vez do outro capitão",
              decidido ? (
                "Foi o que sobrou. Bora para o servidor."
              ) : !minhaVez ? (
                <>
                  <span aria-hidden className="spinner mr-2 size-3.5 align-[-0.1em] text-amber-400" />
                  Escolhendo o próximo ban…
                </>
              ) : (
                `Você é o capitão. Restam ${livres.length} mapas, o último é o jogado.`
              ),
            )}
            <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3 sm:gap-3">
              {MAPAS.map((mapa) => {
                const ban = banidos.find((b) => b.mapa === mapa);
                return (
                  <li key={mapa}>
                    <button
                      type="button"
                      // Não usa `disabled`: o foco do teclado se perderia a cada jogada.
                      aria-disabled={!!ban || !minhaVez}
                      aria-label={ban ? `${mapa}, banido ${ban.meu ? "por você" : "pelo outro capitão"}` : decidido === mapa ? `${mapa}, mapa da partida` : `Banir ${mapa}`}
                      onClick={() => !ban && minhaVez && setBanidos((b) => [...b, { mapa, meu: true }])}
                      className={`aperta group relative block h-24 w-full overflow-hidden rounded-controle border text-left sm:h-32 ${
                        decidido === mapa ? "border-2 border-amber-400" : "border-zinc-700"
                      } ${ban || !minhaVez ? "cursor-default" : "cursor-pointer hover:border-amber-500"}`}
                    >
                      <span aria-hidden style={mapArtStyle(mapa)} className={`absolute inset-0 transition-[opacity,transform] duration-300 ease-saida motion-reduce:transition-none ${ban ? "opacity-25 grayscale" : minhaVez ? "group-hover:scale-106 group-focus-visible:scale-106" : decidido ? "" : "opacity-60"}`} />
                      <span className={`absolute bottom-2 left-3 font-display text-xl font-bold uppercase drop-shadow-[0_1px_4px_rgb(0_0_0/0.9)] ${ban ? "text-zinc-300 line-through" : "text-cream"}`}>
                        {mapa}
                      </span>
                      {/* Com mouse ou teclado, o mapa diz o que o clique faz antes de ele valer. */}
                      {!ban && minhaVez && (
                        <span aria-hidden className="absolute top-2 right-2 flex items-center gap-1 rounded-controle bg-zinc-950 px-2 py-0.5 text-meta font-semibold text-amber-300 opacity-0 transition-opacity duration-150 group-hover:opacity-100 group-focus-visible:opacity-100">
                          <Icon name="x" className="size-3.5" />
                          Banir
                        </span>
                      )}
                      {ban && (
                        <span className="carimbo absolute top-2 right-2 rounded-controle bg-zinc-950 px-2 py-0.5 text-meta font-semibold text-zinc-200">
                          {ban.meu ? "Você baniu" : "Ele baniu"}
                        </span>
                      )}
                      {decidido === mapa && (
                        <span className="carimbo absolute top-2 right-2 rounded-controle bg-amber-500 px-2 py-0.5 text-meta font-bold text-zinc-950">Vai ser aqui</span>
                      )}
                    </button>
                  </li>
                );
              })}
            </ul>
            <div className="mt-auto flex min-h-13 items-center">
              {decidido ? (
                <Button size="lg" className="chega max-sm:w-full" onClick={() => vai(3)}>
                  Jogar a partida
                </Button>
              ) : (
                <p className="text-sm text-zinc-300">Na partida de verdade são 10 mapas e um relógio por jogada.</p>
              )}
            </div>
          </>
        )}

        {etapa === 3 && decidido && (
          <>
            {cabeca("Vitória no sufoco", "O placar vem do servidor e já cai no seu perfil.")}
            <div className="relative grid flex-1 content-center gap-6 overflow-hidden rounded-controle border border-zinc-700 p-4 sm:grid-cols-2 sm:p-8">
              <span aria-hidden style={mapArtStyle(decidido)} className="absolute inset-0 opacity-30" />
              <div className="relative flex flex-col items-start gap-3">
                <p className="flex items-center gap-3 font-display text-xl font-bold text-cream uppercase">
                  <ResultMark won className="size-8 text-lg" />
                  {decidido}
                </p>
                <div className="carimbo">
                  <Score first={13} second={11} won className="text-7xl sm:text-8xl" />
                </div>
                <Badge tone="ouro">MVP da partida: {EU}</Badge>
              </div>
              <dl className="stagger relative grid grid-cols-2 gap-x-4 gap-y-5 self-center">
                {(
                  [
                    ["Abates", "22"],
                    ["Dano por round", "91"],
                    ["Rating", <RatingBadge key="r" value={RATING} size="lg" />],
                    ["RP", <Delta key="rp" value={rpDelta(true, RATING)} className="chega inline-block [animation-delay:140ms]" />],
                  ] as [string, ReactNode][]
                ).map(([nome, valor]) => (
                  <div key={nome}>
                    <dt className="text-sm text-zinc-200">{nome}</dt>
                    <dd className="mt-1 font-display text-4xl leading-none font-bold text-cream tabular-nums">{valor}</dd>
                  </div>
                ))}
              </dl>
            </div>
            <div className="flex flex-col gap-3 sm:flex-row">
              <BotaoAcesso size="lg">Quero jogar de verdade</BotaoAcesso>
              <Button size="lg" variant="secundario" onClick={recomeca}>
                Jogar de novo
              </Button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
