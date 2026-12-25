# Agenda

Onde cada um diz em que horário pode jogar. Regras em `src/lib/agenda.ts`, banco em `src/lib/agenda-db.ts`, tela em
`src/app/agenda`. Tabela única: `availability_votes` (dia, hora, jogador, quando marcou), no fuso de Brasília.

## Regras

- 15h a 23h. De hoje até o domingo da semana que vem (`lastOpenDay`) dá para marcar, até a hora começar. 30 dias para trás ficam para consulta.
- O número de um horário é de **interessados**, não de vagas. Vaga só existe no lobby, e é de quem entra.
- Todo voto lido passa por `isActiveMember`: contagem, nomes, semana, início, mínimo e avisos usam a mesma regra.
- Ao bater 10, cada organizador recebe um aviso por horário, uma vez só. O site nunca abre lobby sozinho.

## Quem grava

| Ação | Função | Observação |
| --- | --- | --- |
| Salvar a grade, marcar ou desmarcar num cartão | `saveVotesTx` | Marca e desmarca juntos. Se um horário fechou, nada é gravado |
| Copiar para amanhã | `copyTodayTx` | Só soma |

As duas terminam em `writeVotesTx`, o único lugar que grava: uma transação, com trava por horário na mesma ordem. Ação nova
passa por ele. O pedido diz sempre o estado final (marcado ou desmarcado), nunca "troque": assim uma tela atrasada, um toque
duplo ou uma nova tentativa depois de queda de rede não desfaz o que já foi gravado.

## Tela

- Faixa da semana (`week-strip.tsx`): uma consulta para os sete dias (`agendaWeek`).
- Grade (`my-day.tsx`): a seleção fica na aba (`draft.ts`, sessionStorage) até o Salvar. Só guarda o que difere do salvo.
- Central (`organizer-panel.tsx`): `organizerBoard` separa o dia em abrir, acompanhar e quase lá. Não decide regra.
- Lista (`hour-card.tsx`, `hour-filters.tsx`): um cartão aberto por vez. Filtro e ordem não vão ao servidor.
- Tudo lê o mesmo estado, então um toque atualiza os números juntos. `agenda-live.tsx` traz o que os outros
  fazem e recarrega na hora cheia, quando um horário fecha.

## Inteligência de disponibilidade (ainda não existe)

O que dá para responder com o que já é gravado, sem migração:

| Pergunta | De onde sai |
| --- | --- |
| Dias e horários mais procurados | `availability_votes` por dia da semana e hora |
| Horários de costume de cada um | `availability_votes` do jogador, com um mínimo de semanas |
| Quantos horários com 10 viraram lobby | `availability_votes` com `lobbies.scheduled_at` na mesma hora cheia |
| Quantos lobbies viraram partida | `lobbies` com a partida ligada a eles |

Limites: quem desmarca some da tabela, então não dá para saber quantos desistiram. Lobby marcado para hora quebrada
(20h30) não se liga a um horário.

Quando for feito:

- Arquivo próprio (`src/lib/agenda-insights.ts`), só leitura e com `isActiveMember`. A página da Agenda não espera por ele.
- Agregar no banco e guardar o resultado em cache por algumas horas: o passado não muda.
- Só com volume. Poucas semanas de dados dão conclusão errada, então a tela precisa dizer quantos dias foram contados.
- Costume de uma pessoa aparece só para ela, até decidirmos o contrário.
