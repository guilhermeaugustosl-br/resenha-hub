# Permissões e auditoria

Matriz de quem pode fazer o quê no RESENHA HUB (RH-BL-8) e como cada ação fica
registrada (RH-BL-9). A regra no código está em `src/lib/permissions.ts`
(`hasRole`, `canManageLobby`) e em `src/lib/auth.ts` (`requirePlayer`,
`requireLobbyManager`).

Papéis: **Jogador** (`member`) < **Organizador** (`organizer`) < **Admin** (`admin`) < **Superadmin** (`superadmin`).
O superadmin pode tudo que o admin pode, e mais o que está marcado abaixo. As
regras de hierarquia ficam em `assignableRoles`, `canManageUser` e
`canChangeRole` (`src/lib/permissions.ts`).

Tudo de organizador/admin fica no **Gerenciamento interno** (`/admin`), com
abas: Usuários, Pedidos de acesso, Convites, Comprometimento, Links da comunidade, Servidores e
Auditoria. Cada aba aparece só para quem pode abrir.

## Matriz

| Ação | Jogador | Organizador | Admin (superadmin igual, salvo indicado) | Registro (audit_log) |
| --- | --- | --- | --- | --- |
| Entrar/sair de lobby, check-in próprio, votar na agenda | sim | sim | sim | `lobby.checkin` |
| Veto como capitão do próprio time | capitão | capitão | capitão | `match.veto_done` no fim |
| Criar lobby | não | sim | sim | `lobby.created` |
| Ver "Prontos para o mix" na Agenda (quem falta abrir) | não | sim | sim | — |
| Gerenciar lobby: times, capitão, veto/sorteio, timer, placar, encerrar, servidor, check-in por alguém, estender check-in, tirar jogador, cancelar | não | só no lobby que criou | em qualquer lobby | `match.*`, `lobby.*` |
| Jogar o veto pelo capitão ausente | não | não (só os 2 capitães; o timer joga por quem sumir) | não | `veto_actions.actor_id` nulo = timer |
| Registrar/anular falta (Comprometimento) | não | sim, qualquer jogador | sim | `falta.*` |
| Regras do check-in | não | não | sim | `settings.checkin_saved` |
| Convites, confirmar e-mail à mão | não | não | sim (convite de admin: só superadmin) | `invite.*`, `player.email_confirmed_by_admin` |
| Pedidos de acesso: aprovar, recusar, mandar outro link | não | não | sim (sempre entra como jogador) | `access_request.*` |
| Nível inicial do jogador | não | não | sim | `player.level_set` |
| Papel: Jogador ⇄ Organizador | não | não | sim (não muda o próprio nem mexe em admin) | `player.role_set` (gatilho do banco) |
| Papel: promover/rebaixar Admin | não | não | **só superadmin** | `player.role_set` (gatilho do banco) |
| Papel: criar/rebaixar Superadmin | não | não | **só direto no banco** | `player.role_set` com `direct: true` |
| Editar apelido/SteamID64 de alguém (engrenagem) | não | não | de quem está abaixo (admin: jogador e organizador; superadmin: também admin) | `player.edited` |
| Excluir usuário (X) | não | não | de quem está abaixo; não exclui quem está em lobby em andamento | `player.deleted` |
| Excluir a própria conta (Meu perfil) | sim | sim | sim (superadmin não); bloqueado com lobby em andamento | `player.self_deleted` |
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
- Excluir marca o jogador como `deleted` (não entra mais, some das listas) e
  apaga o login no Supabase Auth, liberando o e-mail. Partidas e auditoria
  continuam com o apelido. Quando é o próprio jogador que exclui, também somem
  SteamID64, foto, funções, votos da agenda e avisos.
