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
