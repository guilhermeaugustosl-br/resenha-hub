import Link from "next/link";
import { LINK } from "@/components/data";
import { Faq, Steps, Tip } from "@/components/help";

export const TS_DOWNLOAD = "https://www.teamspeak.com/en/downloads/?product=ts3#ts3client";

/** Como o código chega dentro do TeamSpeak: a pessoa sabe o que procurar. */
export function TsCodeExample() {
  return (
    <figure className="flex w-full flex-col gap-1.5">
      <div aria-hidden className="rounded-controle border border-zinc-700 bg-zinc-950 p-3 text-sm">
        <p className="font-semibold text-azul-hi">RESENHA HUB</p>
        <p className="text-zinc-100">
          Seu código no site é <strong className="text-amber-300">482913</strong>. Não foi você? Ignore.
        </p>
      </div>
      <figcaption className="text-meta text-zinc-400">
        Exemplo. No TeamSpeak ele abre numa janelinha e também fica na aba de conversa, embaixo.
      </figcaption>
    </figure>
  );
}

/** Seção de TeamSpeak da Ajuda. */
export function TeamspeakGuide() {
  return (
    <>
      <p className="text-zinc-300">
        Ligue seu TeamSpeak ao site <strong>uma vez só</strong>. Daí em diante, quando os times são confirmados, o site
        te leva sozinho para o canal do seu time. No fim da partida, ele te traz de volta para o canal geral.
      </p>
      <Steps>
        <li>
          Não tem o programa? <a href={TS_DOWNLOAD} target="_blank" rel="noreferrer" className={LINK}>Baixe o TeamSpeak 3</a>{" "}
          e instale no PC em que você joga. É grátis e não precisa criar conta.
        </li>
        <li>
          Se o TeamSpeak já estiver aberto, <strong>feche</strong>.
        </li>
        <li>
          Nesse mesmo PC, abra <Link href="/perfil#teamspeak" className={LINK}>Meu perfil</Link>,
          desça até <strong>TeamSpeak</strong> e toque em <strong>Entrar no TeamSpeak e ligar</strong>.
        </li>
        <li>
          O TeamSpeak abre já no servidor da Resenha. Volte ao site e espere aparecer <strong>TS ligado</strong>. Pronto.
        </li>
      </Steps>
      <Tip>
        Você entra com um código no fim do nome, tipo <strong>Slayde K7P2M</strong>. É ele que mostra ao site quem é você.
        Depois de ligar, feche o TeamSpeak e toque em <strong>Entrar no TeamSpeak</strong>, no mesmo lugar: você volta com
        seu nick normal.
      </Tip>
      <div className="flex flex-col gap-2">
        <Faq q="Toquei no botão e não ligou.">
          <p>
            Feche o TeamSpeak e toque no botão de novo. Se não abrir nada, falta instalar o TeamSpeak 3. Continua sem ligar?
            No mesmo lugar, abra <strong>Não deu certo ou está no celular?</strong> e toque em{" "}
            <strong>Ligar com código</strong>: você escolhe seu nome na lista e digita o código que chega dentro do
            TeamSpeak.
          </p>
          <TsCodeExample />
        </Faq>
        <Faq q="Alguém consegue ligar o meu TeamSpeak no lugar dele?">
          <p>
            Não. O código do nome é só seu. E, no outro jeito, o código chega só dentro do seu TeamSpeak. Quem toca no nome
            errado não recebe nada e não liga nada.
          </p>
        </Faq>
        <Faq q="Fechei o TeamSpeak. Como volto?">
          <p>
            Em Meu perfil, na parte TeamSpeak, toque em <strong>Entrar no TeamSpeak</strong>. Não precisa ligar de novo.
            Ali também aparece se você está <strong>Conectado</strong> ou <strong>Desconectado</strong> agora.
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
