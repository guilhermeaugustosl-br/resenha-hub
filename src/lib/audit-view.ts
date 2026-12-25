/** Tela /admin/auditoria: filtros vindos da URL e nomes das ações em português. */

export const ACTION_LABELS: Record<string, string> = {
  "player.role_set": "Mudou papel",
  "player.level_set": "Mudou nível inicial",
  "player.edited": "Editou jogador",
  "player.deleted": "Excluiu jogador",
  "player.self_deleted": "Excluiu a própria conta",
  "player.email_confirmed_by_admin": "Confirmou e-mail à mão",
  "invite.created": "Criou convite",
  "invite.revoked": "Revogou convite",
  "invite.redeemed": "Usou convite (cadastro)",
  "invite.signup_redone": "Refez cadastro do convite",
  "access_request.approved": "Aprovou pedido de acesso",
  "access_request.rejected": "Recusou pedido de acesso",
  "access_request.resent": "Mandou outro link de acesso",
  "lobby.created": "Criou lobby",
  "lobby.rematch": "Chamou mais uma partida",
  "lobby.cancelled": "Cancelou lobby",
  "lobby.kicked": "Tirou jogador do lobby",
  "lobby.checkin": "Check-in",
  "lobby.checkin_by_organizer": "Check-in feito pelo organizador",
  "lobby.checkin_extended": "Estendeu o check-in",
  "lobby.checkin_missed": "Faltou no check-in",
  "lobby.test_filled": "Completou com jogadores de teste",
  "match.balanced": "Montou os times",
  "match.teams_confirmed": "Confirmou os times",
  "match.teams_undone": "Desfez os times",
  "match.veto_done": "Fim do veto",
  "match.veto_reset": "Recomeçou o veto",
  "match.veto_timer": "Mudou o timer do veto",
  "match.maps_drawn": "Sorteou os mapas",
  "match.server_loaded": "Carregou a partida no servidor",
  "match.server_released": "Liberou a partida no servidor",
  "match.finished": "Encerrou a partida",
  "match.corrected": "Corrigiu resultado",
  "match.voided": "Anulou partida",
  "falta.registrada": "Registrou falta",
  "falta.auto": "Falta automática",
  "falta.anulada": "Anulou falta",
  "server.created": "Cadastrou servidor",
  "server.enabled": "Ativou servidor",
  "server.disabled": "Desativou servidor",
  "teamspeak.connected": "Ligou o TeamSpeak ao site",
  "teamspeak.disconnected": "Desligou o TeamSpeak do site",
  "server.secrets_updated": "Trocou senhas do servidor",
  "season.opened": "Abriu temporada",
  "season.closed": "Encerrou temporada",
  "settings.checkin_saved": "Mudou regras do check-in",
  "backup.saved": "Guardou o backup do banco",
  "test.purged": "Apagou dados de teste",
  "community_link.created": "Adicionou link da comunidade",
  "community_link.updated": "Editou link da comunidade",
  "community_link.deleted": "Apagou link da comunidade",
};

export const actionLabel = (a: string) => ACTION_LABELS[a] ?? a;

export const PAGE_SIZE = 50;

export type AuditFilters = {
  actor?: string; // id do jogador, ou "sistema" (sem autor)
  action?: string;
  entity?: string; // id do lobby/jogador/servidor etc.
  from?: string; // AAAA-MM-DD (horário de Brasília)
  to?: string;
  before?: number; // paginação: id < before
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const ACTION = /^[a-z_]+\.[a-z_]+$/;

type Raw = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) =>
  (Array.isArray(v) ? v[0] : v)?.trim() || undefined;

/** Aceita só valores no formato esperado; o resto é ignorado. */
export function parseAuditFilters(raw: Raw): AuditFilters {
  const f: AuditFilters = {};
  const actor = one(raw.quem);
  if (actor && (actor === "sistema" || UUID.test(actor))) f.actor = actor;
  const action = one(raw.acao);
  if (action && ACTION.test(action)) f.action = action;
  const entity = one(raw.alvo);
  if (entity && /^[0-9a-z-]{1,64}$/i.test(entity)) f.entity = entity.toLowerCase();
  const from = one(raw.de);
  if (from && DAY.test(from)) f.from = from;
  const to = one(raw.ate);
  if (to && DAY.test(to)) f.to = to;
  const before = Number(one(raw.antes));
  if (Number.isSafeInteger(before) && before > 0) f.before = before;
  return f;
}

/** Monta a query string da próxima página mantendo os filtros. */
export function auditQuery(f: AuditFilters): string {
  const p = new URLSearchParams();
  if (f.actor) p.set("quem", f.actor);
  if (f.action) p.set("acao", f.action);
  if (f.entity) p.set("alvo", f.entity);
  if (f.from) p.set("de", f.from);
  if (f.to) p.set("ate", f.to);
  if (f.before) p.set("antes", String(f.before));
  const s = p.toString();
  return s ? `?${s}` : "";
}

/** Link para o que foi mexido, quando existe uma página para isso. */
export function entityHref(entity: string, id: string | null): string | null {
  if (!id || !UUID.test(id)) return null;
  if (entity === "lobbies") return `/lobbies/${id}`;
  if (entity === "players") return `/jogadores/${id}`;
  if (entity === "seasons") return `/temporadas/${id}`;
  return null;
}

const ROLE_PT: Record<string, string> = {
  superadmin: "Superadmin",
  admin: "Admin",
  organizer: "Organizador",
  member: "Jogador",
};

/** Resumo curto do campo data de um registro, para a lista. */
export function describeData(
  action: string,
  data: unknown,
): { text: string | null; direct: boolean } {
  if (!data || typeof data !== "object") return { text: null, direct: false };
  const d = data as Record<string, unknown>;
  const direct = d.direct === true;
  if (action === "player.role_set") {
    const to = ROLE_PT[String(d.to ?? d.role ?? "")] ?? String(d.to ?? d.role ?? "?");
    const from = d.from ? ROLE_PT[String(d.from)] ?? String(d.from) : null;
    const who = d.nickname ? `${d.nickname}: ` : "";
    return { text: `${who}${from ? `de ${from} para ${to}` : `entrou como ${to}`}`, direct };
  }
  if (action === "player.deleted" || action === "player.self_deleted")
    return { text: `${d.nickname ?? "?"} (${ROLE_PT[String(d.role)] ?? d.role})`, direct };
  if (action === "player.edited") {
    const parts = Object.entries(d).map(([k, v]) => {
      const c = v as { from?: string | null; to?: string | null };
      const label = k === "nickname" ? "apelido" : k === "steamId64" ? "SteamID64" : k;
      return `${label}: ${c?.from ?? "vazio"} → ${c?.to ?? "vazio"}`;
    });
    return { text: parts.join(" · ") || null, direct };
  }
  const parts = Object.entries(d)
    .filter(([k]) => k !== "direct" && k !== "dbUser")
    .map(([k, v]) => `${k}: ${typeof v === "object" ? JSON.stringify(v) : String(v)}`);
  const text = parts.join(" · ");
  return { text: text ? (text.length > 160 ? `${text.slice(0, 157)}...` : text) : null, direct };
}
