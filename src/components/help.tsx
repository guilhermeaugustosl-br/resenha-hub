import type { ReactNode } from "react";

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
    <section id={id} className="scroll-mt-24 flex flex-col gap-3">
      <h2 className="text-xl font-bold text-amber-400">{title}</h2>
      {children}
    </section>
  );
}

/** Pergunta que abre e fecha (sem JavaScript, funciona em qualquer celular). */
export function Faq({ q, children }: { q: string; children: ReactNode }) {
  return (
    <details className="group rounded-lg border border-zinc-800 bg-zinc-900/60 px-4 py-3 open:border-zinc-700">
      <summary className="cursor-pointer list-none font-semibold text-zinc-100 marker:hidden">
        <span className="mr-2 inline-block text-amber-500 transition-transform group-open:rotate-90">›</span>
        {q}
      </summary>
      <div className="mt-2 flex flex-col gap-2 text-sm leading-relaxed text-zinc-300">{children}</div>
    </details>
  );
}

/** Passo numerado. */
export function Steps({ children }: { children: ReactNode }) {
  return (
    <ol className="flex list-decimal flex-col gap-1.5 pl-5 text-sm leading-relaxed text-zinc-300 marker:font-bold marker:text-amber-500">
      {children}
    </ol>
  );
}

export function Tip({ children }: { children: ReactNode }) {
  return (
    <p className="rounded-lg border border-amber-700/50 bg-amber-500/5 px-3 py-2 text-sm text-zinc-300">
      {children}
    </p>
  );
}

/** Como achar o SteamID64: usado na Ajuda e no Bem-vindo. */
export function SteamIdGuide() {
  return (
    <div className="flex flex-col gap-3 text-sm text-zinc-300">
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
