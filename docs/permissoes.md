# Permissões e auditoria

Matriz de quem pode fazer o quê no RESENHA HUB (RH-BL-8) e como cada ação fica
registrada (RH-BL-9). A regra no código está em `src/lib/permissions.ts`
(`hasRole`, `canManageLobby`) e em `src/lib/auth.ts` (`requirePlayer`,
`requireLobbyManager`).

Papéis: **Jogador** (`member`) < **Organizador** (`organizer`) < **Admin** (`admin`).

## Matriz

| Ação | Jogador | Organizador | Admin | Registro (audit_log) |
| --- | --- | --- | --- | --- |
| Entrar/sair de lobby, check-in próprio, votar na agenda | sim | sim | sim | `lobby.checkin` |
| Veto como capitão do próprio time | capitão | capitão | capitão | `match.veto_done` no fim |
| Criar lobby | não | sim | sim | `lobby.created` |
| Gerenciar lobby: times, capitão, veto/sorteio, timer, placar, encerrar, servidor, check-in por alguém, estender check-in, tirar jogador, cancelar | não | só no lobby que criou | em qualquer lobby | `match.*`, `lobby.*` |
| Jogar o veto pelo capitão ausente | não | no lobby que criou, **só pelo próprio time se estiver jogando** | idem, em qualquer lobby | `veto_actions.actor_id` |
| Registrar/anular falta (Comprometimento) | não | sim, qualquer jogador (decisão do Gui, 11/12) | sim | `falta.*` |
| Regras do check-in | não | não | sim | `settings.checkin_saved` |
| Convites, confirmar e-mail à mão | não | não | sim | `invite.*`, `player.email_confirmed_by_admin` |
| Nível inicial do jogador | não | não | sim | `player.level_set` |
| Papel: Jogador ⇄ Organizador | não | não | sim (não muda o próprio nem mexe em admin) | `player.role_set` (gatilho do banco) |
| Papel: promover/rebaixar Admin | não | não | **só direto no banco** | `player.role_set` com `direct: true` |
| Servidores CS2 e senhas | não | não | sim | `server.*` |
| Temporadas, corrigir/anular resultado | não | não | sim | `season.*`, `match.corrected`, `match.voided` |
| Ver a auditoria (`/admin/auditoria`) | não | não | sim | — |

## Como o registro funciona

- O registro entra **na mesma transação** da ação (`withAuditTx`/`auditTx` em
  `src/lib/audit.ts`, ou direto nas funções `*Tx` de `src/lib`). Se a ação
  falha, nada é registrado; se o registro falha, a ação volta atrás.
- **Mudança de papel** é registrada por um gatilho no banco (migração 0020),
  então vale também para mudanças feitas no SQL Editor ou no Table Editor do
  Supabase. O site informa o autor com `set_config('resenha.actor_id', ...)`;
  sem isso o registro sai sem autor e com `direct: true`.
- `actor_name` guarda o apelido de quem fez. Se o jogador for excluído, o
  registro continua (`actor_id` vira nulo) e o nome não se perde.
- `/admin/auditoria` lista tudo com filtros (quem, ação, lobby/jogador, datas)
  e mostra organizadores e admins cujo papel atual não tem registro de quem deu.

## Pendências conhecidas

- Montar/confirmar/desfazer times e recomeçar o veto (`teamAction` em
  `src/app/actions/lobbies.ts`) ainda gravam o registro logo depois da ação, fora
  da transação. Ficou para depois para não conflitar com o trabalho no fluxo do
  lobby.
- Carregar a partida no servidor e confirmar e-mail à mão dependem de chamada
  externa (RCON, Supabase Auth): o registro é gravado depois que ela dá certo.
- Promover alguém a admin pelo site não existe. Decisão do Gui: manter só no
  banco (agora auditado) ou criar o botão.
