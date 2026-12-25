import type { ReactNode } from "react";
import { CHIP_ROW, chipClass, Disclosure } from "@/components/data";
import { Icon } from "@/components/icons";

/** Bloco de seção das páginas de ajuda, com âncora para linkar direto. */
export function HelpSection({
  id,
  title,
  children,
}: {
  id: string;
  title: string;
  children: ReactNode;
}) {
  return (
    <section id={id} className="flex scroll-mt-24 flex-col gap-3 wrap-anywhere">
      <h2 className="section-title text-2xl">{title}</h2>
      {children}
    </section>
  );
}

/** Atalhos para as seções da página. */
export function PageNav({ items, children }: { items: readonly (readonly [string, string])[]; children?: ReactNode }) {
  return (
    <nav aria-label="Nesta página" className={CHIP_ROW}>
      {items.map(([id, label]) => (
        <a key={id} href={`#${id}`} className={chipClass(false)}>
          {label}
        </a>
      ))}
      {children}
    </nav>
  );
}

/** Pergunta que abre e fecha (sem JavaScript, funciona em qualquer celular). */
export function Faq({ q, children }: { q: string; children: ReactNode }) {
  return (
    <Disclosure title={<span className="text-base">{q}</span>}>
      <div className="flex max-w-prose flex-col gap-2">{children}</div>
    </Disclosure>
  );
}

/** Passo numerado. */
export function Steps({ children }: { children: ReactNode }) {
  return (
    <ol className="flex list-decimal flex-col gap-2 pl-5 text-base leading-relaxed text-zinc-300 marker:font-bold marker:text-amber-300">
      {children}
    </ol>
  );
}

export function Tip({ children }: { children: ReactNode }) {
  return (
    <div className="flex items-start gap-3 rounded-controle border border-azul/60 bg-zinc-900 px-4 py-3 text-sm text-zinc-100">
      <Icon name="info" className="size-5 text-azul-hi" />
      <p className="min-w-0">{children}</p>
    </div>
  );
}

/** Como achar o SteamID64: usado na Ajuda e no Bem-vindo. */
export function SteamIdGuide() {
  return (
    <div className="flex flex-col gap-3 text-zinc-300">
      <p>
        O SteamID64 é um número de <strong>17 dígitos</strong> que começa com <code className="text-amber-300">7656</code>.
        Ele é público (qualquer um vê no seu perfil da Steam) e é o que o servidor usa para saber que é você. Sem ele o
        servidor não te deixa entrar na partida.
      </p>
      <p className="font-semibold text-zinc-100">Jeito mais fácil (app da Steam no PC):</p>
      <Steps>
        <li>Abra a Steam e clique no seu nome lá em cima, no canto direito.</li>
        <li>
          Clique em <strong>Detalhes da conta</strong>.
        </li>
        <li>
          Logo abaixo do título aparece <strong>ID Steam: 7656…</strong>. Copie esse número.
        </li>
      </Steps>
      <p className="font-semibold text-zinc-100">Pelo navegador ou celular:</p>
      <Steps>
        <li>Abra o seu perfil na Steam (no app do celular: seu avatar › Ver perfil › Compartilhar › Copiar link).</li>
        <li>
          Se o link for <code className="text-amber-300">steamcommunity.com/profiles/7656…</code>, pode colar o link
          inteiro aqui no site, a gente tira o número sozinho.
        </li>
        <li>
          Se o link for <code className="text-amber-300">steamcommunity.com/id/seu-apelido</code>, ele não tem o número.
          Use o jeito do app no PC acima.
        </li>
      </Steps>
      <Tip>
        A gente <strong>nunca</strong> pede login, senha ou código da Steam. Se alguém pedir em nome da Resenha, é golpe.
      </Tip>
    </div>
  );
}
