import { hasRole, type Role } from "./permissions";

/**
 * Roteiros do tour guiado (botão "?" no topo). Só dados: quem desenha o
 * destaque e o balão é src/components/tour.tsx.
 *
 * `target` é um seletor CSS; na lista, vale o primeiro que estiver visível
 * (o menu do computador e o do celular são diferentes). Preferimos aria-label,
 * name e href, que já existem nas telas. Se uma tela mudar e o alvo sumir, o
 * passo aparece no meio da tela, e o teste e2e/tour.spec.ts avisa.
 */
export type SimStage = "aberto" | "lotado" | "pronto" | "veto" | "mapa" | "conectado" | "fim";

export type TourStep = {
  title: string;
  text: string;
  target?: string | string[];
  /** Página do passo, quando não é a do tour. */
  path?: string;
  /** Pula o passo se o alvo não existir agora (ex.: nenhum lobby aberto). */
  optional?: true;
  /** A pessoa faz: tocar no alvo avança o tour. */
  click?: true;
  /** Só na simulação: em que ponto o mix de mentira está neste passo. */
  stage?: SimStage;
};

export type Tour = {
  id: string;
  title: string;
  summary: string;
  path: string;
  min: Role;
  /** Só aparece com um TeamSpeak ligado ao site: sem ele, a tela não existe. */
  needsTs?: true;
  steps: TourStep[];
};

export const SIM_PATH = "/ajuda/simulacao";

const MAIS = 'nav[aria-label="Menu do celular"] button[aria-expanded]';
/** Item do menu: no celular, o que não está na barra de baixo fica em "Mais". */
const menu = (href: string) => [
  `nav[aria-label="Menu principal"] a[href="${href}"]`,
  `nav[aria-label="Menu do celular"] a[href="${href}"]`,
  MAIS,
];

export const TOURS: Tour[] = [
  {
    id: "geral",
    title: "Conhecer o site",
    summary: "O que é cada coisa, em 1 minuto",
    path: "/",
    min: "member",
    steps: [
      {
        title: "Bem-vindo à Resenha",
        text: "Vou te mostrar onde fica cada coisa. Toque em Próximo para seguir, ou em Continuar depois para parar e voltar daqui.",
      },
      {
        target: "main section:has(h1)",
        title: "Seu resumo",
        text: "Seu RP (os pontos que valem no ranking), sua posição, vitórias e as últimas partidas. O botão abre suas estatísticas completas.",
      },
      {
        target: menu("/agenda"),
        title: "Agenda",
        text: "Marque os horários em que você pode jogar. Quando junta gente suficiente, um organizador abre o lobby.",
      },
      {
        target: menu("/lobbies"),
        title: "Lobbies",
        text: "É aqui que você garante a vaga. Cada lobby é um mix 5x5 com dia e hora marcados.",
      },
      {
        target: menu("/ranking"),
        title: "Ranking",
        text: "Quem está no topo da Resenha. Dá para ordenar por RP, vitórias, Rating, K/D e mais.",
      },
      {
        target: menu("/partidas"),
        title: "Partidas",
        text: "O histórico de tudo que já rolou, com placar e estatísticas de cada um. No celular, fica dentro de Mais.",
      },
      {
        target: menu("/comunidade"),
        title: "Comunidade e o resto",
        text: "TeamSpeak e links do grupo ficam em Comunidade. Em Mais ficam temporadas, conquistas, mapas e a Ajuda. No celular, Comunidade também está lá.",
      },
      {
        target: 'header button[aria-label^="Avisos"]',
        title: "Sininho",
        text: "Avisa quando abre lobby, quando começa o check-in e quando a partida é liberada. Fique de olho nele em dia de mix.",
      },
      {
        target: 'header a[aria-label^="Meu perfil"]',
        title: "Seu perfil",
        text: "Troque foto e nick, coloque seu SteamID64 e escolha suas funções. Sem o SteamID64 você não entra em lobby.",
      },
      {
        target: 'header button[aria-label="Ajuda e tour guiado"]',
        title: "Ficou perdido? Volte aqui",
        text: "Neste botão ficam todos os tours e a página de Ajuda. O próximo que vale fazer é Jogar um mix: você treina o passo a passo sem risco.",
      },
    ],
  },
  {
    id: "partida",
    title: "Jogar um mix",
    summary: "Treine do lobby ao placar, sem valer nada",
    path: SIM_PATH,
    min: "member",
    steps: [
      {
        stage: "aberto",
        title: "Um mix de mentira",
        text: "Aqui você treina tudo antes do jogo de verdade. Nada é salvo e ninguém vê. Os outros jogadores são inventados.",
      },
      {
        stage: "aberto",
        target: '[data-tour="sim-topo"]',
        title: "O lobby",
        text: "Mostra o dia, o formato (MD1 é um mapa, MD3 é melhor de três), quantas vagas já foram e em que etapa o mix está.",
      },
      {
        stage: "aberto",
        target: '[data-tour="sim-entrar"]',
        click: true,
        title: "Garanta sua vaga",
        text: "Falta 1 jogador. Toque em Entrar no lobby.",
      },
      {
        stage: "lotado",
        target: '[data-tour="sim-lista"]',
        title: "Você está dentro",
        text: "Se as 10 vagas já tivessem ido, você entraria na fila de espera e subiria sozinho quando alguém saísse. Não vai dar para jogar? Saia do lobby o quanto antes.",
      },
      {
        stage: "lotado",
        target: '[data-tour="sim-checkin"]',
        click: true,
        title: "Confirme presença",
        text: "Quando lota, começa o check-in e você tem 5 minutos. Quem não confirma perde a vaga e pontos de comprometimento. Toque em Estou pronto.",
      },
      {
        stage: "pronto",
        target: '[data-tour="sim-times"]',
        title: "Os times",
        text: "O site divide os 10 em dois times equilibrados pelo RP, ou os capitães escolhem um por vez. Aqui você caiu de capitão. Com o TeamSpeak ligado no perfil, você já vai para o canal do seu time.",
      },
      {
        stage: "veto",
        target: '[data-tour="sim-ban"]',
        click: true,
        title: "Veto de mapas",
        text: "Os capitães banem mapas um por vez, até sobrar o que vai ser jogado. É a sua vez: toque no mapa destacado para banir.",
      },
      {
        stage: "mapa",
        target: '[data-tour="sim-mapa"]',
        title: "Mapa definido",
        text: "Sobrou um. Agora o organizador libera a partida, e o sininho avisa você.",
      },
      {
        stage: "mapa",
        target: '[data-tour="sim-conectar"]',
        click: true,
        title: "Entre no servidor",
        text: "No jogo de verdade este botão abre o CS2 já no servidor, então use no PC em que você joga. Aqui é só treino: toque nele.",
      },
      {
        stage: "conectado",
        target: '[data-tour="sim-ready"]',
        title: "Avise que está pronto",
        text: "Dentro do CS2, digite .ready no chat. A partida só começa quando todo mundo digitar.",
      },
      {
        stage: "fim",
        target: '[data-tour="sim-placar"]',
        title: "O resultado vem sozinho",
        text: "Quando a partida acaba, placar e estatísticas aparecem no site e seu RP muda: sobe na vitória, desce na derrota.",
      },
      {
        stage: "fim",
        title: "Pronto para o próximo mix",
        text: "É só isso. Quando abrir lobby de verdade, o caminho é o mesmo: entrar, confirmar presença e tocar em Partida liberada.",
      },
    ],
  },
  {
    id: "agenda",
    title: "Marcar horário na agenda",
    summary: "Diga quando você pode jogar",
    path: "/agenda",
    min: "member",
    steps: [
      {
        target: 'main nav[aria-label="Semana"]',
        title: "Escolha o dia",
        text: "Dá para marcar de hoje até o fim da semana que vem; as setas trocam de semana. As barrinhas mostram o movimento, e os dias que já passaram guardam quem marcou.",
      },
      {
        target: 'main [aria-label="Escolher horários"]',
        optional: true,
        title: "Marque seus horários",
        text: "Depois do tour, toque em todas as horas em que você pode jogar e em Salvar. Dourado é o que você escolheu.",
      },
      {
        target: "main ul button[aria-expanded]",
        title: "Quantos já marcaram",
        text: "A barra enche conforme a galera marca. Toque no horário para ver os nomes e o lobby. Quando completa, um organizador pode abrir o lobby.",
      },
      {
        target: 'main a[href^="https://wa.me"]',
        optional: true,
        title: "Chame a galera",
        text: "Manda a parcial do dia no grupo do WhatsApp.",
      },
      {
        target: menu("/lobbies"),
        title: "Marcar não garante vaga",
        text: "Quando o lobby abrir, quem marcou recebe aviso no sininho. A vaga é de quem entra no lobby.",
      },
    ],
  },
  {
    id: "perfil",
    title: "Arrumar meu perfil",
    summary: "Foto, SteamID64 e funções",
    path: "/perfil",
    min: "member",
    steps: [
      {
        target: 'main div:has(> div > input[aria-label="Escolher foto"])',
        title: "Sua foto",
        text: "Envie uma imagem ou use a mesma foto da Steam.",
      },
      {
        target: "main div:has(> #f-steamId)",
        title: "SteamID64: o mais importante",
        text: "É por esse número público de 17 dígitos que o servidor sabe que é você. Sem ele, não dá para entrar em lobby. O link Onde acho? ensina a encontrar. Nunca pedimos senha da Steam.",
      },
      {
        target: "#teamspeak",
        optional: true,
        title: "Seu TeamSpeak",
        text: "Ligue uma vez e o site te leva sozinho para o canal do seu time. O tour Ligar meu TeamSpeak mostra cada passo.",
      },
      {
        target: "main form:has(#f-alt)",
        title: "Suas funções",
        text: "Diga em que função você prefere jogar. Ajuda os capitães a montar o time e não te prende a nada.",
      },
      {
        target: 'main section:has([role="meter"])',
        optional: true,
        title: "Nível de Comprometimento",
        text: "Faltar no check-in ou abandonar a partida tira pontos daqui e desconta do seu RP. Jogar até o fim devolve.",
      },
      {
        target: 'main a[href^="/jogadores/"]',
        title: "Suas estatísticas",
        text: "Aqui você abre seu perfil público, com K/D, Rating, histórico e evolução. É o que os outros veem.",
      },
    ],
  },
  {
    id: "teamspeak",
    title: "Ligar meu TeamSpeak",
    summary: "Uma vez só, e o site te põe no canal do time",
    path: "/perfil",
    min: "member",
    needsTs: true,
    steps: [
      {
        target: "#teamspeak",
        title: "Para que serve",
        text: "Quando os times fecham, o site te leva para o canal do seu time no TeamSpeak. No fim, te traz de volta. Você só precisa ligar uma vez.",
      },
      {
        target: '[data-tour="ts-preparar"]',
        optional: true,
        title: "1. Vá para o PC e feche o TeamSpeak",
        text: "Faça isto no PC em que você joga. Se o TeamSpeak já estiver aberto, feche. Se não tiver instalado, o link para baixar está aqui.",
      },
      {
        target: '[data-tour="ts-entrar"]',
        optional: true,
        title: "2. Toque no botão",
        text: "O TeamSpeak abre já no servidor da Resenha, com um código no final do seu nome. É por ele que o site sabe que é você. Não precisa escolher nem digitar nada.",
      },
      {
        target: '[data-tour="ts-pronto"]',
        optional: true,
        title: "3. Espere aparecer TS ligado",
        text: "Volte para esta página. Em alguns segundos ela mostra TS ligado, em verde.",
      },
      {
        target: '[data-tour="ts-reserva"]',
        optional: true,
        title: "Se não der certo",
        text: "Toque aqui para ligar de outro jeito: você escolhe seu nome e digita um código que só chega no seu TeamSpeak.",
      },
      {
        title: "É só isso",
        text: "Depois, basta estar no TeamSpeak quando os times forem confirmados. Chegou atrasado? Na página da partida tem o botão Ir para o canal do meu time.",
      },
    ],
  },
  {
    id: "ranking",
    title: "Entender o ranking",
    summary: "RP, Rating e as colunas",
    path: "/ranking",
    min: "member",
    steps: [
      {
        target: 'main section[aria-label="Pódio"]',
        optional: true,
        title: "O pódio",
        text: "Os três primeiros da ordem escolhida. Toque em alguém para abrir o perfil.",
      },
      {
        target: 'main nav[aria-label="Ordenar ranking por"]',
        optional: true,
        title: "Ordene como quiser",
        text: "O padrão é o RP. Toque em outra opção para ver quem lidera em vitórias, Rating, HS% e mais.",
      },
      {
        target: "main div:has(> table)",
        optional: true,
        title: "A tabela",
        text: "RP mede resultado: sobe na vitória e desce na derrota. Rating mede como você jogou, e 1,00 é a média. No celular aparece uma coluna por vez, além do RP: toque em outra opção ali em cima para trocar.",
      },
      {
        target: 'main section[aria-label="Destaques"]',
        optional: true,
        title: "Destaques",
        text: "Quem é o melhor em cada estatística.",
      },
      {
        title: "Como subir",
        text: "Vencer é o que mais conta, e vencer time mais forte vale mais. Jogar bem aumenta um pouco o ganho e diminui um pouco a perda.",
      },
    ],
  },
  {
    id: "partidas",
    title: "Rever partidas",
    summary: "Placar e estatísticas de cada jogo",
    path: "/partidas",
    min: "member",
    steps: [
      {
        target: 'main [data-tour="filtro-partidas"]',
        title: "Encontre uma partida",
        text: "Filtre por mapa, jogador, data ou tipo (no celular, toque em Filtrar partidas). Escolha você mesmo em Jogador para ver só as suas.",
      },
      {
        target: 'main ul a[href^="/partidas/"]',
        optional: true,
        title: "Abra o cartão",
        text: "Mostra placar e se você venceu. Tocando nele, você vê os times, as estatísticas de cada um e quem foi o MVP.",
      },
      {
        title: "Quando aparece",
        text: "A partida entra aqui sozinha assim que o resultado sai. As de treino têm um selo e não mexem no RP.",
      },
    ],
  },
  {
    id: "organizador",
    title: "Organizar um mix",
    summary: "Criar lobby e levar até o placar",
    path: "/lobbies",
    min: "organizer",
    steps: [
      {
        target: 'main a[href="/lobbies/novo"]',
        title: "Crie o lobby",
        text: "Só organizadores veem este botão. Pela Agenda também dá: quando um horário enche, aparece Abrir lobby.",
      },
      {
        path: "/lobbies/novo",
        target: 'main div:has(> select[name="format"])',
        title: "Formato",
        text: "MD1 é um mapa só. MD3 é melhor de três.",
      },
      {
        path: "/lobbies/novo",
        target: 'main div:has(> input[name="scheduledAt"])',
        title: "Dia e hora",
        text: "Com horário, o check-in só abre perto do jogo. Vazio, o lobby é para agora.",
      },
      {
        path: "/lobbies/novo",
        target: 'main div:has(> label > input[name="practice"])',
        title: "Treino",
        text: "Marque para jogar sem mexer em RP, ranking, temporada e conquistas.",
      },
      {
        path: "/lobbies/novo",
        title: "Depois que lotar",
        text: "Dentro do lobby você acompanha o check-in, escolhe os dois capitães e toca em Montar times. Vem o veto e, no fim, você libera a partida. O placar volta sozinho.",
      },
      {
        path: "/montar-times",
        target: "main h1",
        title: "Só quer sortear?",
        text: "Em Montar times você marca quem vai jogar e o site divide. Nada fica salvo e não vale ranking.",
      },
      {
        path: "/admin/comprometimento",
        target: 'main nav[aria-label="Gerenciamento interno"]',
        title: "Gerenciamento interno",
        text: "Em Comprometimento você registra ou anula faltas. As outras abas aparecem conforme o seu papel.",
      },
      {
        path: "/ajuda/organizadores",
        target: "main h1",
        title: "Guia do organizador",
        text: "Todos os detalhes, inclusive o que fazer quando algo dá errado, estão nesta página.",
      },
    ],
  },
];

/** Cadastro recente: o tour abre sozinho na primeira entrada. */
export const isNewPlayer = (createdAt: Date, now = new Date()) =>
  now.getTime() - createdAt.getTime() < 3 * 24 * 60 * 60_000;

export const tourById = (id: string) => TOURS.find((t) => t.id === id);

export const toursFor = (role: Role, ts: boolean) => TOURS.filter((t) => hasRole(role, t.min) && (ts || !t.needsTs));

/** Tours que a pessoa ainda não terminou, com o que ficou pela metade na frente. */
export const pendingTours = (role: Role, ts: boolean, progress: TourSaved["progress"]) =>
  toursFor(role, ts)
    .filter((t) => !progress[t.id]?.done)
    .sort((a, b) => Number((progress[b.id]?.step ?? 0) > 0) - Number((progress[a.id]?.step ?? 0) > 0));

export const stepPath = (t: Tour, i: number) => t.steps[i]?.path ?? t.path;

export type TourProgress = { step: number; done: boolean };
export type TourSaved = { progress: Record<string, TourProgress>; invited: boolean };

export const EMPTY_SAVED: TourSaved = { progress: {}, invited: false };

/** Lê o que ficou guardado no navegador, ignorando lixo e tours que não existem mais. */
export function parseSaved(raw: string | null): TourSaved {
  try {
    const x = JSON.parse(raw ?? "null");
    if (!x || typeof x !== "object") return EMPTY_SAVED;
    const progress: TourSaved["progress"] = {};
    for (const t of TOURS) {
      const p = x.progress?.[t.id];
      if (!p || !Number.isInteger(p.step)) continue;
      progress[t.id] = { step: Math.min(Math.max(p.step, 0), t.steps.length - 1), done: p.done === true };
    }
    return { progress, invited: x.invited === true };
  } catch {
    return EMPTY_SAVED;
  }
}

type Rect = { top: number; left: number; width: number; height: number };

/**
 * Onde o balão fica: embaixo do alvo, senão em cima, senão grudado na borda
 * mais longe dele. Sem alvo, no meio. `arrow` é a posição da pontinha.
 */
export function placeCard(
  target: Rect | null,
  card: { width: number; height: number },
  view: { width: number; height: number },
): { top: number; left: number; arrow: { side: "top" | "bottom"; left: number } | null } {
  const edge = 12;
  const gap = 16;
  const clamp = (x: number, max: number) => Math.max(edge, Math.min(x, max));
  const maxLeft = view.width - card.width - edge;
  if (!target)
    return { top: clamp((view.height - card.height) / 2, Infinity), left: clamp((view.width - card.width) / 2, maxLeft), arrow: null };

  const center = target.left + target.width / 2;
  const left = clamp(center - card.width / 2, maxLeft);
  const arrowLeft = Math.max(20, Math.min(center - left, card.width - 20));
  const below = target.top + target.height + gap;
  if (below + card.height <= view.height - edge) return { top: Math.max(edge, below), left, arrow: { side: "top", left: arrowLeft } };
  const above = target.top - gap - card.height;
  // Alvo ainda fora da tela (rolando até ele): o balão espera na borda.
  if (above >= edge) return { top: clamp(above, view.height - card.height - edge), left, arrow: { side: "bottom", left: arrowLeft } };
  const targetIsHigh = target.top + target.height / 2 <= view.height / 2 || target.height > view.height / 2;
  return { top: targetIsHigh ? clamp(view.height - card.height - edge, Infinity) : edge, left, arrow: null };
}
