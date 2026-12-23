import Link from "next/link";
import { Faq, Steps, Tip } from "@/components/help";

export const TS_DOWNLOAD = "https://www.teamspeak.com/en/downloads/?product=ts3#ts3client";

/** Como o código chega dentro do TeamSpeak: a pessoa sabe o que procurar. */
export function TsCodeExample() {
  return (
    <figure className="flex w-full flex-col gap-1.5">
      <div aria-hidden className="rounded-md border border-zinc-700 bg-zinc-950 p-3 text-sm">
        <p className="font-semibold text-sky-300">RESENHA HUB</p>
        <p className="text-zinc-200">
          Seu código no site é <strong className="text-amber-300">482913</strong>. Não foi você? Ignore.
        </p>
      </div>
      <figcaption className="text-xs text-zinc-500">
        Exemplo. No TeamSpeak ele abre numa janelinha e também fica na aba de conversa, embaixo.
      </figcaption>
    </figure>
  );
}

/** Seção de TeamSpeak da Ajuda. */
export function TeamspeakGuide() {
  return (
    <>
      <p className="text-sm text-zinc-300">
        Ligue seu TeamSpeak ao site <strong>uma vez só</strong>. Daí em diante, quando os times são confirmados, o site
        te leva sozinho para o canal do seu time. No fim da partida, ele te traz de volta para o canal geral.
      </p>
      <Steps>
        <li>
          Não tem o programa? <a href={TS_DOWNLOAD} target="_blank" rel="noreferrer" className="text-amber-400 underline">Baixe o TeamSpeak 3</a>{" "}
          e instale no PC em que você joga. É grátis e não precisa criar conta.
        </li>
        <li>
          No site, abra <Link href="/perfil#teamspeak" className="text-amber-400 underline">Meu perfil</Link>, desça até{" "}
          <strong>TeamSpeak</strong> e toque em <strong>Abrir o TeamSpeak</strong>. Ele já entra no servidor da Resenha.
        </li>
        <li>
          Com o TeamSpeak aberto, volte ao site e toque em <strong>Ligar meu TS</strong>.
        </li>
        <li>
          Aparece a lista de quem está no TeamSpeak agora. Toque no <strong>seu nome</strong>.
        </li>
        <li>
          Chega um código de 6 números dentro do TeamSpeak. Digite no site e toque em <strong>Confirmar código</strong>.
        </li>
      </Steps>
      <TsCodeExample />
      <Tip>
        Dá para fazer com o site no celular e o TeamSpeak no PC. O que importa é o TeamSpeak estar aberto no PC em que
        você joga.
      </Tip>
      <div className="flex flex-col gap-2">
        <Faq q="Meu nome não aparece na lista.">
          <p>
            A lista só mostra quem está no TeamSpeak da Resenha naquele momento. Confira se você está no servidor certo
            (entre pelo botão <strong>Abrir o TeamSpeak</strong>) e toque em <strong>Não apareci, procurar de novo</strong>.
          </p>
        </Faq>
        <Faq q="O código não chegou.">
          <p>
            Olhe a parte de baixo do TeamSpeak: a conversa com <strong>RESENHA HUB</strong> abre numa aba nova. O código
            vale 10 minutos. Se não achar, espere um minuto e toque em <strong>Mandar outro código</strong>.
          </p>
        </Faq>
        <Faq q="Liguei, mas o site não me levou para o canal.">
          <p>
            Você precisa estar no TeamSpeak quando os times são confirmados. Chegou depois? Na página do lobby ou da
            partida, toque em <strong>Ir para o canal do meu time</strong>.
          </p>
        </Faq>
        <Faq q="Troquei de PC ou reinstalei o TeamSpeak.">
          <p>
            O TeamSpeak pode passar a te ver como outra pessoa. Em Meu perfil, toque em <strong>Desligar meu TS</strong> e ligue
            de novo pelo PC novo.
          </p>
        </Faq>
        <Faq q="É obrigatório?">
          <p>Não. Sem ligar você joga normal, só precisa entrar no canal do seu time por conta própria.</p>
        </Faq>
      </div>
    </>
  );
}
