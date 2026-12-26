# UX e animação

Os 20 princípios que toda tela do HUB segue (pedido do Gui, dez/2026). As cores, medidas e peças estão em
`docs/identidade-visual.md`; aqui fica como a tela **se mexe** e **responde**.

Antes de abrir um PR de tela, passe pela lista. O que dá para medir é conferido sozinho: `src/components/motion.test.ts`
(tempo e curva das animações), `src/lib/validation.test.ts` (entrada bagunçada) e `e2e/ux.spec.ts` (área de toque,
tempo real das entradas, opções no menu, "reduzir movimento").

## Animação

| # | Princípio | Como fazemos | Onde |
| --- | --- | --- | --- |
| 1 | Achata no impacto | O botão achata ao tocar e volta com mola | `btn`, `aperta` |
| 2 | Recuo antes do movimento | A seta puxa para trás antes de avançar | `ARROW` (`data.tsx`), `ease-recuo` |
| 3 | Um foco por vez | Um `<Panel destaque>` por página; gaveta e janela escurecem o resto | `gaveta`, `dialog` |
| 4 | Poses-chave | Cada efeito tem começo, impacto e fim definidos no `@keyframes` | `globals.css` |
| 5 | Partes assentam depois | O que chega passa do ponto e volta; no check-in, o risco e o anel vêm depois do selo; o pódio sobe do 3º ao 1º | `chega`, `confirmado`, `sobe` |
| 6 | Nunca velocidade constante | `ease-saida`, `ease-mola` ou `ease-recuo`. `linear` é proibido, também nas rodinhas | teste |
| 7 | Curvas | O aviso sai do sininho em arco; na Draft Room a foto voa em arco | `cai-do-sino`, `draft-motion.tsx` |
| 8 | Floreio que reforça | O sininho balança junto com o aviso | `sino` |
| 9 | Menos de 300 ms | Cada animação até 300 ms; contando a espera, a entrada inteira até 400 ms | teste |
| 10 | Retorno exagerado | Ban e pick batem como carimbo; campo recusado balança; vaga nova enche | `carimbo`, `nao`, `enche` |
| 11 | Profundidade | Botão com luz em cima e sombra embaixo, que inverte ao apertar | `VARIANT` (`ui.tsx`) |
| 12 | Capricho nos detalhes | "Copiado" ganha o ✓, o placar pula só no número que mudou | `chega` |

## Uso

| # | Princípio | Como fazemos | Onde |
| --- | --- | --- | --- |
| 13 | Alvos grandes e perto | No celular, o que mais se usa fica na barra de baixo; ação da página em `size="lg"` | `mobile-nav.tsx` |
| 14 | Toque maior que o desenho | 44 px sempre. Ícone pequeno ganha `relative after:absolute after:-inset-*` | teste |
| 15 | Menos opções | Menu do computador com 5 links e "Mais"; explicação longa em `<Disclosure>` | `header.tsx` |
| 16 | Grupos de até 7 | "Mais" separado por assunto. Link novo entra num grupo, não numa lista solta | teste |
| 17 | Resposta em até 400 ms | `SubmitButton` em toda ação de formulário (trava e gira na hora); voto da agenda aparece antes do servidor; na troca de página, o contorno da própria página com o título já escrito | `submit-button.tsx`, `carregando.tsx` |
| 18 | Entrada bagunçada, saída limpa | O campo aceita o que se cola: SteamID com espaço, `[U:1:N]` ou link; `connect ip:porta; password x`; e-mail com espaço | `validation.ts` |
| 19 | Igual aos apps conhecidos | Gaveta que se puxa para fechar, Esc e toque fora fecham, sininho com número | `mobile-nav.tsx` |
| 20 | Mais uso, menos animação | Ver abaixo | |

## Quanto animar (princípio 20)

| Com que frequência acontece | Quanto se mexe | Exemplos |
| --- | --- | --- |
| O tempo todo | Nada, ou só a cor | Linha de tabela, link do menu, digitar |
| Toda hora | Até 200 ms, quase sem deslocar | Entrada da página, botão, abrir "Mais" |
| Algumas vezes por mix | Até 300 ms, com mola ou carimbo | Vaga ocupada, ban, placar que muda |
| Raro | Até 600 ms | Sininho tocando, brilho no botão "Pedir acesso" com o mouse em cima, presença confirmada, brilho na carta do MVP, linha do RP no perfil, Draft Room |

## Troca de tela
Avançar: a página antiga sai para a esquerda e a nova vem da direita (`template.tsx`). Botão "Voltar": o contrário, com a
rolagem de antes (`back-button.tsx`). Topo e menu de baixo ficam parados. Navegador sem suporte só esmaece, como antes.

Voltar com o dedo é do aparelho, também no app instalado (iPhone desde o iOS 12.2; Android pelo gesto do sistema). Não
criar um gesto nosso: os dois disparam juntos e a pessoa volta duas telas. O site só não repete a entrada da página
que o aparelho já mostrou deslizando (`hasUAVisualTransition`, iOS 18 em diante).

A abertura com a mira (`splash.tsx`) aparece uma vez por sessão e não bloqueia a página.

## Cenários de `/lobbies`, da sala do lobby e da entrada

Atrás da página, mapas e cenas de jogo se revezam a cada 6 s: o próximo esmaece por cima em 1 s (`src/app/lobbies/fundo-mapas.tsx`).
É a única coisa do site que muda sem ninguém tocar, por isso nada na frente se move. Passa dos 300 ms de propósito (pedido do Gui, 25/12): ninguém espera por ela.

- A visita abre no primeiro quadro de um clipe (`<nome>-inicio.webp`), que começa a andar na hora.
  O próximo só é baixado 3 s antes de entrar. Nunca há mais de dois na página.
- Para com a aba escondida. Com "reduzir movimento" ou economia de dados, fica no primeiro.
- Mapas e cenas (`jogo-*`) se intercalam. Cena nova: sem HUD, sem nome de jogador e sem logo.
- Cada cenário é um clipe mudo de 7 s (até 1,3 MB; no celular, até 0,6 MB), já no tom do site. Mapa é um voo de câmera.
  A foto de mesmo nome entra no lugar com internet lenta ou se o clipe não tocar.
- Login, convite e senha esquecida usam o mesmo fundo (`src/components/entrada.tsx`). Quem não entrou também baixa os
  clipes, por isso `/maps/fundo` fica fora do `src/proxy.ts`.
- Na sala, o fundo fica parado durante o draft e o veto: são telas com relógio e escolha de mapa.
- Imagens em `public/maps/fundo`: 1920x1080 e um recorte em pé de 720x1080 para o celular. Ordem em `fundos.ts`.
- O texto direto sobre o fundo precisa de contraste 4,5:1 no cenário mais claro. Clarear o véu
  (`--sombreado` de `.ambiente-mapas`) pede medir de novo.

## Regras

- Só `transform` e `opacity` (e `clip-path` no título): largura, altura e posição travam celular fraco.
- Enquanto a página carrega aparece o contorno dela (`carregando.tsx`), escolhido pelo endereço, para nada pular na
  chegada. Página nova: acrescente o formato lá; sem isso ela usa o genérico. Seção com páginas dentro precisa de um
  `loading.tsx` próprio que só reexporta o componente, senão a troca de uma para a outra fica parada.
- Em toda página, o que está abaixo da tela surge junto com a rolagem (`surgir.tsx`, ligado no `template.tsx`): quem manda
  é o dedo ou a roda do mouse, não um relógio. Parou no meio, o card para no meio; inteiro, não some mais. Tela nova não
  precisa fazer nada. Não repete ao voltar. Tela com relógio (draft, veto) fica fora com `data-sem-surgir`.
- Efeito próprio abaixo da tela (gráfico que se desenha, medalha que gira) vai dentro de `<AoVer>`: ele espera a pessoa
  chegar. Um ou dois por página.
- Todo efeito novo entra no bloco `prefers-reduced-motion` do `globals.css`.
- Efeito de retorno roda quando o elemento **entra**: para repetir, troque a `key` do que mudou (só do número, não do cartão).

## Card de "realizado"

Toda ação termina com uma resposta. São três jeitos, do mais perto ao mais longe do toque:

1. A mudança já aparece onde a pessoa tocou (horário marcado, ban no veto): não precisa de mais nada.
2. Formulário que continua na tela: texto de `ok` ao lado do botão, pelo `FormState`.
3. O botão some, a página muda ou troca: card de "realizado". Na ação do servidor, antes de
   `revalidatePath` ou `redirect`: `await recado("Você saiu do lobby")`. Se não passou,
   `await recadoErro(motivo)`, para nunca acabar em silêncio.

Título em até 5 palavras, no passado, dizendo o que aconteceu ("Lobby cancelado"). A segunda linha só
entra se contar algo novo. Um card por vez; some em 4,5 s (erro em 9 s) e espera com o mouse em cima.
Pergunta antes (`ConfirmButton`) só no que não tem volta para quem tocou: cancelar lobby, remover alguém,
encerrar partida na mão. A janela mostra o que vai acontecer (o placar salvo, quem venceu). Ban no veto é um
toque só, sem pergunta (decisão do Gui).

Tom `ok` para o que a pessoa ganhou ou fez, `neutro` para sair, apagar e cancelar.

## Faixa do mix ao vivo

Quem está num lobby leva o mix junto em toda página (`faixa-do-mix.tsx`), com o HUB aberto. O que ela diz em cada etapa está em
`src/lib/faixa.ts`, com teste; ela só lê o banco (`/api/faixa`), e a única ação é o mesmo "Estou pronto" da sala.

- Tem começo e fim: aparece 3 h antes do horário (ou na hora, sem horário) e some 10 min depois do resultado.
- Uma informação e um passo por vez. Botão dourado só quando o próximo passo é da pessoa; fora isso, a faixa inteira é o link.
- Some na página do próprio lobby e da própria partida, e dá a vez à barra de salvar da Agenda.
- Fechada no X, só volta quando a etapa muda ou chega a vez da pessoa.
- Barra nova presa embaixo precisa de `data-barra-fixa`, para as duas não disputarem o lugar.

## Início

O Início (`src/app/dashboard.tsx`) responde primeiro "tem mix agora?". A ordem é: lobby de destaque, agenda, resumo do jogador, outros lobbies.

- Um botão dourado só: entrar no lobby. Sem lobby, a agenda ocupa o lugar dele e o botão é "Marcar meus horários".
- Convite (tour, instalar o app) é uma linha, um por visita (`aviso-inicio.tsx`). Aviso novo entra ali, nunca em cartão.
- O que só o navegador sabe não pode empurrar a página: o lugar do aviso já vem guardado (`.vaga-aviso`).

## Novidades

`/novidades` abre sem login e mostra o que mudou no site como um story (`src/app/novidades/story.tsx`). Os itens ficam em
`src/lib/novidades.ts`; as imagens e os vídeos mudos (1080x1480), em `public/novidades/midia`, com jogadores inventados.

- Imagem fica 7 s, vídeo passa quando acaba. Tem pausa, e começa pausado com "reduzir movimento".
- A fila é a rolagem do navegador, sem gesto próprio. As bolinhas são um controle único, de tocar ou arrastar.
- `/novidades#draft-room` abre direto naquele item.

## Página de chegada

É a página inicial de quem não entrou (`src/app/chegada/`) e funciona como página de venda: promessa, demonstração,
diferença, detalhes, comunidade, passos, dúvidas e convite. Tudo leva a uma ação só, **Pedir acesso**; "Entrar" fica no topo.

- A demonstração (`noite-de-mix.tsx`) usa as contas de verdade (`balance.ts`, `rp-fixo.ts`) com jogadores inventados, e
  diz isso na tela. Mudou a regra no site, muda ali sozinho.
- Nada de número, depoimento ou nome de jogador inventado como se fosse real.
- O vídeo só anda enquanto a abertura está na tela (`enquanto`, em `fundo-mapas.tsx`): lendo o resto, não baixa mais clipes.
- No celular, o botão acompanha a leitura e some onde a página já mostra um botão dourado (`barra-acesso.tsx`).
- No computador, o menu do topo leva a cada trecho (`rolar.tsx`). Link para dentro da página desliza e leva o foco: use `<LinkTrecho>`.
- Com mouse, a mira do cartaz segue o ponteiro (`mira.tsx`) e fecha sobre um botão. É a única peça que reage ao mouse sem clique.
- Alguns detalhes andam com o bloco do `surgir.tsx`, pela mesma rolagem: `varre`, `risca`, `encontra` e `assenta` (`globals.css`).
  Não criar outro observador para isso.
- As perguntas abrem animando a altura: é a única exceção à regra de só `transform` e `opacity`, porque são poucas linhas no fim da página.
- Só o que se toca responde ao mouse. Cartão que apenas informa não levanta, para não parecer botão.
- Opção escolhida numa fila usa o `<Trilho>`: o risco dourado desliza até ela.
- Número que muda enquanto se arrasta não anima; só o que muda por um toque.
