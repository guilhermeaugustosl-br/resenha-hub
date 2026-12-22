# Identidade visual da Resenha CS2

Base: o cartaz da comunidade (fundo preto, dourado e o "RESENHA" em pincel creme).
Referência funcional: plataformas de mix como a ACEMIX, sem copiar o visual delas.

## Símbolo
Mira do CS com a xícara da resenha no meio: competitividade (mira) + resenha sem tilt (cafezinho).
Arquivo: `src/components/logo.tsx` (`<LogoMark />` e `<Logo />`). Ícones gerados: `src/app/icon.svg`,
`favicon.ico`, `apple-icon.png`, `opengraph-image.jpg` (prévia do link no WhatsApp) e `public/logo-512.png`.

## Mascote (boneco do café)
O jogador de máscara de gás tomando café, recortado do cartaz da comunidade, é a imagem principal da página inicial.
Arquivo: `src/assets/boneco-cafe.webp` (395x365, bordas já esfumadas com transparência para se fundir ao fundo),
usado com `next/image` em `src/app/page.tsx`, que entrega AVIF/WebP no tamanho certo para cada tela.
A prévia do link no WhatsApp (`src/app/opengraph-image.jpg`) também usa o mascote ao lado do logo.
A mira com a xícara continua como símbolo pequeno (cabeçalho, ícones).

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
então qualquer classe `zinc-*` ou `amber-*` já sai na paleta. Verde e vermelho continuam para vitória/erro.

## Tipografia
- **Permanent Marker** (`font-brush`): só no logo e em destaques grandes, como o "RESENHA" do cartaz.
- **Saira Condensed** (`font-display`): títulos, menu e botões, em caixa alta.
- **Geist** (`font-sans`): textos corridos e formulários.
- Lema: classe `tagline` ("COMPETITIVIDADE E EVOLUÇÃO").

## Componentes visuais: o cartaz (22/12/2026)
A ideia que amarra tudo é o cartaz da comunidade: foto de mapa impressa em preto e dourado, frase a pincel,
título gigante e papel rasgado. Classes em `src/app/globals.css`, para não repetir cor e fonte página a página:
- `<PageHero map kicker title>` (`src/components/page-hero.tsx`): topo padrão das páginas. `<PosterPhoto map>` é só a foto em duas cores.
- `poster` + `bleed`: faixa de borda a borda com a base rasgada. `poster-title`: título gigante. `numeral`: número de placar.
- `brush`: frase curta a pincel (uma por tela). `stamp`: carimbo (VETADO, VITÓRIA, DERROTA).
- `btn` + `btn-glow`: botão principal, chapa dourada com dois cantos cortados.
- `surface`: cartão liso. `section-title`: subtítulo com o risco dourado. `eyebrow`: rótulo pequeno em caixa alta.
- Cantos quase retos: os raios `md` a `2xl` do Tailwind foram reduzidos no `@theme`.
- Foto do jogador atrás de texto sempre leva o véu escuro por cima (ver `dashboard.tsx`).

Navegação: no celular, barra fixa embaixo (`src/components/mobile-nav.tsx`) com Início, Lobbies,
Ranking, Partidas e "Mais" (resto do menu + Sair). No computador, menu no topo com as telas de
organização agrupadas em "Admin". Link novo vai no array `MAIN` de `header.tsx`.

Peças reutilizáveis: `LobbyCard`, `StatusPill` e `SlotsBar` (`src/components/lobby-card.tsx`),
`mapBackground()` (`src/components/map-art.ts`: foto do mapa em `public/maps`, ou fundo só de CSS para mapa sem foto).
