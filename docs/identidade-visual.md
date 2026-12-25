# Identidade visual da Resenha CS2

Base: o cartaz da comunidade (fundo preto, dourado e o "RESENHA" em pincel creme).
Referência funcional: plataformas de mix como a ACEMIX, sem copiar o visual delas.

## Símbolo
Mira do CS com a xícara da resenha no meio: competitividade (mira) + comunidade, a resenha sem tilt (cafezinho).
Arquivo: `src/components/logo.tsx` (`<LogoMark />` e `<Logo />`). Ícones gerados: `src/app/icon.svg`,
`favicon.ico`, `apple-icon.png`, `opengraph-image.jpg` (prévia do link no WhatsApp) e `public/logo-512.png`.

## RØGUE (a tag) e o mascote
RØGUE é a tag da comunidade: **R**esenha, zer**Ø** toxicidade, **G**ood game, **U**nião e **E**ntretenimento.
O boneco de máscara de gás tomando café está com a gente desde o primeiro cartaz e nunca sai: a tag entra junto dele.
- `<CartazRogue />` (`src/components/rogue.tsx`): boneco, mira, RØGUE e "Resenha CS2". Na página inicial de quem não
  entrou, no login, na senha esquecida e no convite.
- `<Valores />` (`src/app/chegada/valores.tsx`): as cinco letras com o significado, na página inicial de quem não entrou.
- Slogan no rodapé de todas as páginas: Resenha • Zero Toxicidade • Good Game • União • Entretenimento.
- Arquivos em `src/assets/rogue/`, tirados da arte do Gui (dez/2026): `mascote.webp` (740x412, fundo transparente, no
  tamanho original) e o letreiro em SVG, que não perde nitidez em tela nenhuma.
- O vermelho do Ø só existe na tag. No resto do site, vermelho é derrota ou perigo.
- A mira com a xícara continua como símbolo pequeno (cabeçalho, ícones), e o site segue se chamando RESENHA HUB.

## Medalhas das conquistas
Emblema de seis lados (`src/components/medal.tsx`), formato escolhido pelo Gui. O metal diz o quanto é difícil: bronze no
começo, prata no meio, ouro para poucos (mapa `METAL` em `achievements.tsx`). Conquista nova entra nos mapas `ICON` e `METAL`.
A que falta fica apagada; o brilho passa uma vez, só nas ganhas.

## Cores
| Uso | Cor | Classe Tailwind |
| --- | --- | --- |
| Fundo | `#0b0907` | `bg-zinc-950` |
| Cartões | `#17130f` | `bg-zinc-900` |
| Bordas | `#29231b` | `border-zinc-800` |
| Texto | `#f3e6d0` (creme) | `text-cream` / `text-zinc-100` |
| Texto apagado | `#a99b87` | `text-zinc-400` |
| Dourado (ação, destaque) | `#e89f1a` | `bg-amber-500` / `text-amber-500` |

As escalas `zinc` e `amber` do Tailwind foram trocadas em `src/app/globals.css` pelas cores da marca,
então qualquer classe `zinc-*` ou `amber-*` já sai na paleta. Verde, vermelho e azul têm cor própria (abaixo):
não use `emerald-*`, `red-*` nem `sky-*`. A exceção são as cores de fora: faixas do Premier e degraus das patentes.

## Tipografia
- **Permanent Marker** (`font-brush`): só no logo e em destaques grandes, como o "RESENHA" do cartaz.
- **Saira Condensed** (`font-display`): títulos, menu e botões, em caixa alta.
- **Geist** (`font-sans`): textos corridos e formulários.
- Lema: "Onde a competitividade encontra a comunidade" (`LEMA` em `src/lib/marca.ts`), classe `tagline`.
  Quer dizer: dá para querer vencer, subir no ranking e melhorar sem abrir mão do respeito, das amizades e da diversão.
  Está no rodapé, na página de chegada, na imagem do resultado e na prévia do link (na arte e no texto).

## Componentes visuais (dez/2026)
Classes utilitárias em `src/app/globals.css`, para não repetir cor e fonte página a página:
- `btn` (Saira em caixa alta, toque que afunda). Use pelo `<Button>` ou `buttonClass()`.
- `section-title`: subtítulo com o risco dourado.
- `eyebrow`: rótulo pequeno em caixa alta, só no "Carregando".
- Todo `h2` sai em caixa alta; um grão leve de pôster fica por cima do site inteiro.

## Design System (dez/2026)
A base de todas as telas.

### O que cada cor significa
| Cor | Token | Uso |
| --- | --- | --- |
| Dourado | `amber-*` | Ação e o **meu** time. O adversário fica neutro (`zinc-300`) |
| Verde e vermelho fortes | `vitoria`, `derrota` | **Só** resultado de partida: lateral, quadro V/D, placar. Em texto pequeno, `derrota-hi` |
| Verde e vermelho suaves | `ok`, `ruim` | Deu certo, erro, perigo |
| Azul | `azul`, `azul-hi` | Informação. Nunca identifica um time |
| Laranja | `impacto` | Rating de alto impacto (1,8 ou mais) |
| Neutros | `superficie-alta`, `linha-campo` | Fundo de selo e item em foco; contorno de campo e botão |

- Na partida ao vivo, no veto e nos times da sala vale o mesmo: meu time em dourado e primeiro (na partida), o outro neutro.
- No veto, mapa que entra na partida tem contorno dourado; banido fica cinza e riscado, com o nome de quem baniu.
- Quem não jogou a partida não tem "meu time": os dois nomes ficam neutros.
- A cor nunca vai sozinha: o resultado leva V ou D, o selo leva o nome do estado.
- `src/components/contrast.test.ts` lê as cores das próprias peças e mede o contraste sobre a página e os
  painéis, também com o mouse em cima (4,5:1 em texto, 3:1 em contorno).

### Medidas
- Texto: `text-meta` (12 px, o mínimo), `text-sm`, `text-base`, `text-titulo` (36 px) e `text-heroi` (48 px).
- Cantos: `rounded-controle` (8 px), `rounded-cartao` (16 px) e `rounded-palco` (24 px, só na Draft Room).
- Movimento: `duration-100`, `duration-200` ou `duration-300` com `ease-saida` (ou `ease-mola` e `ease-recuo`; os 20
  princípios de UX e animação estão em `docs/ux.md`). Só `transform` e `opacity`,
  e sempre com saída para quem pede menos movimento.
- Área de toque: 44 px (`min-h-11`) em tudo que se toca.

### Nível de efeito
0. Calmo: formulários e gerenciamento interno, sem efeito.
1. Padrão: `<Panel>`, relevo leve.
2. Destaque: `<Panel destaque>`, no máximo um por página.
3. Imersivo: só a Draft Room. Nela o movimento pode ir até 600 ms (`draft-motion.tsx`).

### Peças (`src/components/ui.tsx`)
- `<Button variant>` e `<ButtonLink variant>`: `principal` (o padrão, um por bloco), `secundario`, `leve`, `confirmar`, `perigo`;
  `size="lg"` para a ação da página. Ação que apaga ou anula é `perigo`, nunca `principal`.
  Link não trava: ação indisponível é `<Button disabled>`. No `SubmitButton`, use `buttonClass("principal")`.
- `<Field>`, `<Select>`, `<Textarea>` e `<Check>` (caixa de marcar): rótulo sempre visível; dica e erro aparecem juntos e ligados ao campo;
  `required` já escreve "(obrigatório)", fora do rótulo. Não monte `<input>` ou `<select>` na mão.
- `<Alert kind>`: `error`, `ok` ou `info`.
- `<Card title>`: cartão com título `<h2>`; use `as="h1"` quando o cartão é a página inteira (entrar, criar lobby).
  Página com vários cartões abre com `<PageHeader>`.
- Listas: `<ul className={LIST}>`; link no meio do texto: `className={LINK}` (`data.tsx`).
- Páginas de texto: `HelpSection`, `PageNav`, `Steps`, `Tip` e `Faq` (`help.tsx`).
- `<Badge tone>`: selo de estado, com `dot` para "acontecendo agora".
- `<PageHeader title actions>` (`page-header.tsx`): topo de página.
- `<Icon name>` (`icons.tsx`): enfeite por padrão; `label` só quando o ícone é a única informação.

### Tabelas e números (`src/components/data.tsx`)
- Tabela: `<TableBox><table className="tabela">`. Número à direita, texto com `text-left`, minha linha com `MY_ROW`.
  No celular nada de arrastar: mostre as colunas que importam (`max-md:hidden` nas outras) e dê um jeito de ver o
  resto: a ordem no ranking, os grupos Geral, Duelo e Extras na página da partida (`column-groups.tsx`).
- `<StatPanel>` com `<Stat>` (`mini` = rótulo e valor na mesma linha): um quadro só, não um cartão por número.
  Outra lista dividida em células usa a classe `CELL`.
- `<Score>`: meu lado primeiro, na cor do resultado; o outro lado neutro. `<ResultMark>`: quadro V ou D.
  `<Delta>`: variação com sinal, verde sobe e vermelho desce.
- Página da partida encerrada: foto do mapa visível, com lateral e um degradê na cor do resultado de quem vê, que
  some antes do meio. Meu placar leva a cor; o adversário fica neutro. O destaque da página é o cartão do MVP.
- RP em dourado (`text-amber-300`). Rating sempre em `<RatingBadge>`: `ruim`, neutro, `ok` ou `impacto`, com barrinha.
- `<ChipLink>` ou `chipClass` dentro de `CHIP_ROW`: escolher uma opção entre várias.
- `<Disclosure>`: explicação longa e ferramenta de pouco uso, fechadas por padrão.
- Sem dado é `<Dash>`, nunca zero.
- Imagem do resultado (`src/app/partidas/[id]/result-image.ts`): canvas de 1080 px que lê as cores e as fontes
  do `globals.css`. Vencedor primeiro e em verde; só entra Rating e MVP oficial. Dados em `src/lib/share-result.ts`.

Navegação: no celular, barra fixa embaixo (`src/components/mobile-nav.tsx`) com Início, Lobbies,
Agenda, Ranking e "Mais" (gaveta com o resto, por assunto, e o Sair). No computador, menu no topo com cinco links e
"Mais" (`nav-more.tsx`). Link novo vai em um dos grupos de `header.tsx`, nunca solto no topo.

Busca rápida (`src/components/global-search.tsx`): Ctrl/Cmd + K, botão na linha do menu ou lupa no celular. Página nova entra
no catálogo de `src/lib/search.ts`, com as palavras que a pessoa usaria e o papel mínimo.

Lista de lobbies e sala: foto de mapa atrás da página, ligada pela classe `ambiente` em um elemento da
página (`globals.css`). É decoração, não diz o mapa do lobby. Todo texto corrido sobre ela vai dentro de
um painel opaco; direto na foto, só título e rótulo a partir de `zinc-300`.

Peças reutilizáveis: `LobbyCard` (listas), `LobbyFeature` (destaque de `/lobbies`), `LobbyAside` (início),
`MapPhoto`, `StatusPill` e `SlotsBar` (`src/components/lobby-card.tsx`),
`mapBackground()` (`src/components/map-art.ts`: foto do mapa em `public/maps`, ou fundo só de CSS para mapa sem foto).
