/**
 * O que aparece em /novidades, na ordem. Cada `id` é o nome do arquivo em `public/novidades/midia` e o endereço direto
 * (`/novidades#draft-room`). Vídeo tem `<id>.mp4` e o primeiro quadro em `<id>.webp`; imagem só o `.webp`.
 * O título já está escrito na arte: aqui ele serve para o leitor de tela. Trocou um arquivo? Troque o nome (cache longo).
 */
export type Novidade = { id: string; titulo: string; texto: string; video?: true };

export const NOVIDADES: Novidade[] = [
  { id: "capa", titulo: "O RESENHA HUB mudou de nível", texto: "Arraste para o lado e veja tudo o que entrou no site." },
  { id: "teamspeak", titulo: "TeamSpeak: cada time na sua sala", texto: "Os times fecharam, o site leva cada um para a sala do seu time. No fim, todo mundo volta para a Geral. Você liga uma vez só, em Meu perfil." },
  { id: "visual-novo", titulo: "O site inteiro redesenhado", texto: "Início, lobbies, draft, veto, partida, ranking e perfil de cara nova." },
  { id: "mapas-em-video", titulo: "Mapas em vídeo no fundo", texto: "Voo de drone, plant e C4 explodindo atrás dos lobbies.", video: true },
  { id: "animacoes", titulo: "Tudo ganhou movimento", texto: "Cards surgindo, telas deslizando e carregamento novo.", video: true },
  { id: "faixa-ao-vivo", titulo: "O mix te acompanha", texto: "A faixa ao vivo aparece em qualquer página. Acabou o “não vi que começou”.", video: true },
  { id: "draft-room", titulo: "Draft Room", texto: "Os capitães escolhem os times numa tela só para isso.", video: true },
  { id: "complete", titulo: "Alguém caiu? Complete!", texto: "São 5 + 5 minutos para entrar no servidor. Não apareceu, a vaga abre e outro entra." },
  { id: "agenda-varios-horarios", titulo: "Vários horários de uma vez", texto: "Toque em todos os horários da semana em que você pode jogar e pronto.", video: true },
  { id: "agenda-copiar", titulo: "Copie para amanhã", texto: "Os mesmos horários no dia seguinte, com um toque.", video: true },
  { id: "agenda-filtros", titulo: "Agenda: Todos, Meus e Prontos", texto: "Bata o olho e veja qual horário está quase fechando 10." },
  { id: "resultado-mvp", titulo: "MVP em dourado", texto: "Tela de resultado nova, com placar, stats e o destaque da partida.", video: true },
  { id: "compartilhar-resultado", titulo: "A imagem do resultado sai pronta", texto: "Toque em Compartilhar resultado e mande no grupo." },
  { id: "rp", titulo: "+30 na vitória, −25 na derrota", texto: "Essa é a base. O seu Rating na partida ajusta a conta: jogar bem vale mais." },
  { id: "medalhas", titulo: "Conquistas viraram medalhas", texto: "Cada feito tem o seu emblema no perfil." },
  { id: "premier", titulo: "Premier de volta", texto: "O seu Premier aparece no perfil para quem tem conta no Leetify." },
  { id: "steam", titulo: "A Steam a um toque", texto: "Botão direto no perfil de cada jogador." },
  { id: "simular-mix", titulo: "Jogue um mix sem ter conta", texto: "A página inicial simula uma noite inteira. Mande para aquele amigo que vive falando “depois eu entro”.", video: true },
  { id: "pedir-acesso", titulo: "Pedir acesso pelo site", texto: "O admin aprova e o convite chega por e-mail. Vale olhar o spam." },
  { id: "busca", titulo: "Ache tudo pela lupa", texto: "Jogador, partida ou página, em segundos.", video: true },
  { id: "senha-e-conta", titulo: "Sua conta, seu controle", texto: "Olhinho para conferir a senha e opção de excluir a conta quando quiser." },
  { id: "avisos", titulo: "O site avisa cada ação", texto: "Entrou, saiu, salvou, cancelou: ele confirma na hora. E avisa até quando a internet cai.", video: true },
  { id: "corrigido", titulo: "O que incomodava, saiu", texto: "Toque atrasado no draft e no veto não vale mais na vez seguinte, a agenda conta certo e o tour do TeamSpeak parou de travar." },
  { id: "seguranca", titulo: "Seus dados bem guardados", texto: "Revisão de segurança no site inteiro, tudo atualizado e backup criptografado todo dia." },
  { id: "rogue", titulo: "RØGUE", texto: "Resenha, zerØ toxicidade, Good game, União e Entretenimento." },
  { id: "bora", titulo: "Agora só faltam 10 malucos", texto: "Marque seu horário na Agenda e bora!" },
];
