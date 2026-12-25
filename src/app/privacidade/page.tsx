import Link from "next/link";
import type { ReactNode } from "react";
import { LINK } from "@/components/data";
import { PageHeader } from "@/components/page-header";
import { HelpSection, PageNav } from "@/components/help";
import { PRIVACY } from "@/lib/privacy";

export const metadata = { title: "Política de privacidade · RESENHA HUB" };

const sections = [
  ["quem", "Quem cuida dos dados"],
  ["uso", "Quem pode usar"],
  ["dados", "Dados que coletamos"],
  ["finalidade", "Para que usamos"],
  ["quem-ve", "Quem vê o quê"],
  ["terceiros", "Serviços que usamos"],
  ["tempo", "Por quanto tempo"],
  ["direitos", "Seus direitos"],
  ["seguranca", "Segurança"],
  ["mudancas", "Mudanças"],
  ["contato", "Contato"],
] as const;

function P({ children }: { children: ReactNode }) {
  return <p className="leading-relaxed text-zinc-300">{children}</p>;
}

function List({ children }: { children: ReactNode }) {
  return (
    <ul className="flex list-disc flex-col gap-1.5 pl-5 leading-relaxed text-zinc-300 marker:text-amber-300">
      {children}
    </ul>
  );
}

function B({ children }: { children: ReactNode }) {
  return <strong className="font-semibold text-zinc-100">{children}</strong>;
}

function Contact() {
  return PRIVACY.email ? (
    <>
      pelo e-mail{" "}
      <a href={`mailto:${PRIVACY.email}`} className={LINK}>
        {PRIVACY.email}
      </a>{" "}
      ou falando com um admin no grupo da comunidade
    </>
  ) : (
    <>falando com um admin no grupo da comunidade</>
  );
}

export default function PrivacyPage() {
  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-12">
      <div className="flex flex-col gap-6">
        <PageHeader title="Política de privacidade">
          <p>
            O RESENHA HUB é o site do mix da comunidade Resenha CS2. Aqui explicamos, sem juridiquês, quais dados seus o
            site guarda, para quê, quem vê e o que você pode pedir. Seguimos a Lei Geral de Proteção de Dados Pessoais
            (LGPD, Lei n. 13.709/2018).
          </p>
          <p className="mt-2 text-sm text-zinc-400">Última atualização: {PRIVACY.updatedAt}</p>
        </PageHeader>
        <PageNav items={sections} />
      </div>

      <HelpSection id="quem" title="1. Quem cuida dos dados">
        <P>
          A Resenha CS2 é uma comunidade de jogadores, não uma empresa. Quem decide o que o site faz com os dados, e
          responde por eles perante a LGPD (o &quot;controlador&quot;), é a <B>administração da comunidade Resenha CS2</B>,
          que mantém o site. O site não tem anúncios e não vende nada.
        </P>
      </HelpSection>

      <HelpSection id="uso" title="2. Quem pode usar">
        <P>
          O site é fechado: só entra quem recebeu um convite ou teve o pedido de acesso aprovado por um admin. Não há idade mínima. Se você tem{" "}
          <B>menos de 18 anos</B>, seu pai, mãe ou responsável precisa saber e concordar com o uso do site. Para{" "}
          <B>menores de 12 anos</B>, a LGPD (art. 14) exige o consentimento específico de um dos pais ou do
          responsável, que deve ser dado a um admin antes do convite. Dados de crianças e adolescentes são tratados
          sempre no melhor interesse deles, e o responsável pode pedir a exclusão da conta a qualquer momento.
        </P>
      </HelpSection>

      <HelpSection id="dados" title="3. Dados que coletamos">
        <P>
          <B>O que você informa no cadastro:</B>
        </P>
        <List>
          <li>Nick (como você aparece nos lobbies e no ranking);</li>
          <li>E-mail, usado só para login, recuperação de senha e confirmação de conta;</li>
          <li>Senha. Ela é guardada cifrada pelo serviço de login e ninguém da administração consegue vê-la.</li>
        </List>
        <P>
          <B>Se você pedir acesso</B> pelo site, guardamos o nick, o e-mail e o recado (opcional) do pedido, para um
          admin decidir e o link de cadastro chegar até você. Para frear robôs, contamos os pedidos de cada endereço IP
          só com um código embaralhado (hash).
        </P>
        <P>
          <B>O que você informa no perfil:</B>
        </P>
        <List>
          <li>
            SteamID64, o número público do seu perfil Steam. É necessário para entrar no servidor da partida.{" "}
            <B>Nunca pedimos nem guardamos seu login, senha ou qualquer código da Steam.</B>
          </li>
          <li>
            Identificador e apelido do seu TeamSpeak, se você ligar o seu TS (opcional). Servem para o site te levar ao
            canal do seu time. Você pode desligar no perfil quando quiser;
          </li>
          <li>Foto de perfil, se você enviar uma ou escolher usar a foto pública da sua conta Steam (opcional).</li>
        </List>
        <P>
          <B>O que o site registra enquanto você joga:</B>
        </P>
        <List>
          <li>Lobbies em que você entrou, check-in de presença, atrasos e faltas (Nível de Comprometimento);</li>
          <li>Horários que você marcou na agenda;</li>
          <li>
            Partidas, times, veto de mapas, placar e as suas estatísticas de cada mapa (abates, mortes, dano e afins),
            enviadas pelo servidor de CS2 da comunidade;
          </li>
          <li>RP, posição no ranking, temporadas e conquistas;</li>
          <li>Avisos do sininho que o site manda para você.</li>
        </List>
        <P>
          <B>Para segurança:</B>
        </P>
        <List>
          <li>
            Tentativas de login que falharam, para frear quem tenta adivinhar senhas. Guardamos só um código
            embaralhado (hash) do e-mail e do endereço IP, nunca o valor em si;
          </li>
          <li>Um registro das ações feitas por admins e organizadores (por exemplo, editar ou excluir um jogador).</li>
        </List>
        <P>
          <B>No seu aparelho:</B> o site usa cookies apenas para manter você logado e para mostrar a confirmação
          do que você acabou de fazer (some em até um minuto), e guarda no navegador duas preferências simples (se você ligou as notificações e se dispensou o aviso de instalar o app). Não usamos
          cookies de propaganda, rastreadores nem ferramentas de análise de terceiros.
        </P>
        <P>
          <B>O que não coletamos:</B> nome completo, CPF, telefone, endereço, documentos ou dados sensíveis (origem
          racial ou étnica, religião, opinião política, saúde, vida sexual, dados genéticos ou biométricos). Se no
          futuro o site precisar de algum dado novo, esta política será atualizada antes.
        </P>
      </HelpSection>

      <HelpSection id="finalidade" title="4. Para que usamos, e com qual base na lei">
        <P>Cada uso tem um fundamento previsto na LGPD (art. 7º):</P>
        <List>
          <li>
            <B>Fazer o mix funcionar</B> (conta, lobbies, times balanceados, veto, liberar você no servidor, placar,
            ranking, agenda e avisos): é o serviço que você pediu ao criar a conta (execução do serviço, art. 7º, V).
          </li>
          <li>
            <B>Segurança e organização</B> (freio de login, registro de ações de admin, Nível de Comprometimento):
            interesse legítimo da comunidade em manter o site seguro e as partidas justas (art. 7º, IX).
          </li>
          <li>
            <B>Foto de perfil e notificações no navegador:</B> só se você escolher ligar (consentimento, art. 7º, I).
            Você pode tirar a foto ou desligar as notificações quando quiser.
          </li>
        </List>
      </HelpSection>

      <HelpSection id="quem-ve" title="5. Quem vê o quê">
        <List>
          <li>
            <B>Outros membros logados</B> veem seu nick, foto, SteamID64 e links do seu perfil Steam e Faceit, suas
            partidas, estatísticas, RP, conquistas, presença e os horários marcados na agenda. É o mesmo tipo de
            informação que já circulava no grupo do WhatsApp.
          </li>
          <li>
            <B>Admins</B> veem também seu e-mail, para gerenciar contas, convites e pedidos de acesso.
          </li>
          <li>
            <B>Quem não está logado</B> não vê dados de jogadores. As páginas abertas são só o início, o login, o
            pedido de acesso, a Ajuda e esta política.
          </li>
          <li>Seus avisos do sininho são só seus.</li>
        </List>
      </HelpSection>

      <HelpSection id="terceiros" title="6. Serviços que usamos">
        <P>
          Não vendemos nem repassamos seus dados. Para o site existir, alguns serviços processam dados em nosso nome
          (os &quot;operadores&quot;), cada um só com o necessário:
        </P>
        <List>
          <li>
            <B>Supabase</B>: banco de dados, login e armazenamento das fotos, com servidores em São Paulo.
          </li>
          <li>
            <B>Cloudflare</B>: guarda as demos das partidas e a cópia de segurança diária do banco. A cópia sai do site
            já criptografada, e a Cloudflare não consegue abrir. Os servidores podem ficar fora do Brasil.
          </li>
          <li>
            <B>Vercel</B>: hospedagem do site. Os acessos passam pelos servidores dela, que podem ficar fora do Brasil
            (transferência internacional permitida pelo art. 33 da LGPD, para executar o serviço).
          </li>
          <li>
            <B>Servidor de CS2 da comunidade</B> (hospedado na FireGamesNetwork, com o plugin MatchZy): recebe a lista
            de SteamID64 de cada partida e manda de volta o placar e as estatísticas.
          </li>
          <li>
            <B>Steam (Valve), Faceit e Leetify</B>: o site consulta, pelo seu SteamID64, sua foto pública da Steam,
            seu level da Faceit e seus pontos Premier. Só o SteamID64 sai daqui, e só se você o cadastrou.
          </li>
        </List>
        <P>
          Também podemos entregar dados se uma lei ou uma ordem de autoridade pública obrigar.
        </P>
      </HelpSection>

      <HelpSection id="tempo" title="7. Por quanto tempo guardamos">
        <List>
          <li>
            <B>Conta e perfil:</B> enquanto você fizer parte da comunidade. Você mesmo pode excluir a conta em
            Meu perfil: e-mail, senha, SteamID64, foto, funções, horários da agenda e avisos são apagados na hora, e
            você não entra mais.
          </li>
          <li>
            <B>Partidas e estatísticas:</B> ficam no histórico mesmo após a exclusão da conta, porque fazem parte do
            resultado e do ranking dos outros jogadores. Elas continuam com o seu nick. Se quiser, troque o nick
            antes de excluir, e o histórico deixa de mostrar quem você é.
          </li>
          <li>
            <B>Tentativas de login:</B> apagadas depois de 1 dia.
          </li>
          <li>
            <B>Pedidos de acesso:</B> apagados 90 dias depois da resposta do admin, ou junto com a conta se você a
            excluir. Quer que apague antes? É só pedir.
          </li>
          <li>
            <B>Cópias de segurança:</B> cada uma é apagada depois de 30 dias. Um dado que você excluiu ainda fica
            nelas, criptografado, até esse prazo acabar.
          </li>
          <li>
            <B>Avisos do sininho:</B> apagados depois de 30 dias.
          </li>
          <li>
            <B>Registro de ações de admin:</B> enquanto o site existir, para resolver disputas sobre resultados e
            punições.
          </li>
        </List>
        <P>Quando um dado deixa de ser necessário, ele é apagado ou anonimizado.</P>
      </HelpSection>

      <HelpSection id="direitos" title="8. Seus direitos">
        <P>Pela LGPD (art. 18), você pode pedir a qualquer momento:</P>
        <List>
          <li>a confirmação de que tratamos seus dados e uma cópia deles;</li>
          <li>a correção de dados incompletos, errados ou desatualizados;</li>
          <li>a anonimização, o bloqueio ou a eliminação de dados desnecessários, excessivos ou tratados fora da lei;</li>
          <li>a portabilidade dos seus dados;</li>
          <li>a eliminação dos dados tratados com base no seu consentimento, e a revogação desse consentimento;</li>
          <li>a informação de com quem compartilhamos seus dados;</li>
          <li>a informação sobre o que acontece se você não der o consentimento;</li>
          <li>a exclusão da sua conta.</li>
        </List>
        <P>
          Nick e SteamID64 você mesmo corrige, e a conta você mesmo exclui, em{" "}
          <Link href="/perfil" className={LINK}>
            Meu perfil
          </Link>
          . Para o resto, peça <Contact />. Respondemos em até 15 dias. Podemos confirmar que o pedido veio mesmo de
          você antes de atender, só para proteger sua conta.
        </P>
        <P>
          Se achar que seus direitos não foram respeitados, você também pode reclamar na{" "}
          <a
            href="https://www.gov.br/anpd"
            target="_blank"
            rel="noopener noreferrer"
            className={LINK}
          >
            Autoridade Nacional de Proteção de Dados (ANPD)
          </a>
          .
        </P>
      </HelpSection>

      <HelpSection id="seguranca" title="9. Segurança">
        <P>Algumas das medidas que usamos para proteger seus dados:</P>
        <List>
          <li>conexão sempre cifrada (HTTPS);</li>
          <li>senhas guardadas só cifradas, pelo serviço de login;</li>
          <li>cada página e cada ação conferem se você está logado e se tem permissão para aquilo;</li>
          <li>o banco só entrega a quem está logado e não aceita escrita direta do navegador;</li>
          <li>limite de tentativas de login e convites de uso único, guardados só como código embaralhado;</li>
          <li>só admins acessam o painel de gerenciamento, e as ações deles ficam registradas.</li>
        </List>
        <P>
          Nenhum sistema é 100% seguro. Se acontecer um incidente que possa trazer risco ou dano relevante a você,
          avisaremos os afetados e a ANPD, como manda a LGPD.
        </P>
      </HelpSection>

      <HelpSection id="mudancas" title="10. Mudanças nesta política">
        <P>
          Esta política pode mudar quando o site ganhar ou perder funções. A data no topo mostra a última versão, e
          mudanças importantes serão avisadas no site e no grupo da comunidade.
        </P>
      </HelpSection>

      <HelpSection id="contato" title="11. Contato">
        <P>
          Dúvidas sobre esta política ou sobre seus dados: fale com a administração da Resenha <Contact />.
        </P>
      </HelpSection>
    </div>
  );
}
