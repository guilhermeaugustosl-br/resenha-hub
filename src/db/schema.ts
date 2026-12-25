/**
 * Esquema do banco do RESENHA HUB (PostgreSQL no Supabase).
 *
 * Regras gerais:
 * - RLS ligada em todas as tabelas. O navegador (chave pública "anon") só LÊ
 *   o que as políticas abaixo permitem; nenhuma tabela aceita escrita direta.
 * - Toda escrita passa pelas rotas de servidor do Next.js, que se conectam com
 *   DATABASE_URL (papel dono das tabelas) e checam papel/permissão antes.
 * - Tabelas sensíveis (invites, access_requests, game_servers, audit_log) não têm política de
 *   leitura: só o servidor enxerga.
 */
import { sql } from "drizzle-orm";
import {
  type AnyPgColumn,
  boolean,
  check,
  doublePrecision,
  index,
  integer,
  jsonb,
  numeric,
  pgEnum,
  pgPolicy,
  pgTable,
  primaryKey,
  smallint,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  bigserial,
  bigint,
  date,
} from "drizzle-orm/pg-core";
import { authenticatedRole, authUsers } from "drizzle-orm/supabase";

// ---------- Tipos enumerados ----------

/** Hierarquia: superadmin > admin > organizer > member. Capitão é por partida, não papel fixo. */
export const playerRole = pgEnum("player_role", ["superadmin", "admin", "organizer", "member"]);
export const playerStatus = pgEnum("player_status", ["active", "suspended", "deleted"]);
export const lobbyStatus = pgEnum("lobby_status", [
  "open",
  "full",
  "balancing",
  "veto",
  "live",
  "finished",
  "cancelled",
]);
export const matchFormat = pgEnum("match_format", ["bo1", "bo3"]);
export const teamSide = pgEnum("team_side", ["A", "B"]);
export const vetoKind = pgEnum("veto_kind", ["ban", "pick", "side"]);
export const csSide = pgEnum("cs_side", ["CT", "T"]);
export const penaltyKind = pgEnum("penalty_kind", ["warning", "suspension"]);
/** no_show e abandon contam para a escada de punições; os outros não. */
/** Funções preferidas no CS2 (src/lib/cs-roles.ts). Preferência declarada, não habilidade. */
export const csRole = pgEnum("cs_role", ["awper", "entry", "support", "lurker", "igl", "rifler", "anchor"]);
export const penaltyReason = pgEnum("penalty_reason", ["no_show", "abandon", "behavior", "other"]);

// Política padrão: só quem está logado E tem perfil de jogador ativo pode ler.
// A função is_active_member() é criada em drizzle/0000_functions.sql.
const readForMembers = (name: string) =>
  pgPolicy(name, {
    for: "select",
    to: authenticatedRole,
    using: sql`(select private.is_active_member())`,
  });

const createdAt = () => timestamp("created_at", { withTimezone: true }).notNull().defaultNow();

// ---------- Jogadores e acesso ----------

export const players = pgTable(
  "players",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    /** Conta de login. Fica nula se a pessoa excluir a conta (o histórico fica anônimo). */
    userId: uuid("user_id")
      .unique()
      .references(() => authUsers.id, { onDelete: "set null" }),
    nickname: text("nickname").notNull(),
    avatarUrl: text("avatar_url"),
    role: playerRole("role").notNull().default("member"),
    status: playerStatus("status").notNull().default("active"),
    /** Dado público e opcional. Nunca guardamos login, senha ou token da Steam. */
    steamId64: text("steam_id64").unique(),
    /** OpenSkill (Weng-Lin): habilidade estimada e incerteza. */
    ratingMu: doublePrecision("rating_mu").notNull().default(25),
    ratingSigma: doublePrecision("rating_sigma").notNull().default(25 / 3),
    /** Jogador fictício criado pelo admin para testar o fluxo. Fica fora do ranking e pode ser apagado. */
    isTest: boolean("is_test").notNull().default(false),
    /** Função principal e secundária declaradas pelo jogador (opcionais). Só ele mesmo altera. */
    csRoleMain: csRole("cs_role_main"),
    csRoleAlt: csRole("cs_role_alt"),
    createdAt: createdAt(),
  },
  (t) => [
    check(
      "players_cs_roles",
      sql`${t.csRoleAlt} is null or (${t.csRoleMain} is not null and ${t.csRoleAlt} <> ${t.csRoleMain})`,
    ),
    uniqueIndex("players_nickname_lower_idx").on(sql`lower(${t.nickname})`),
    check("players_nickname_len", sql`char_length(${t.nickname}) between 2 and 24`),
    check("players_steam_id64_fmt", sql`${t.steamId64} ~ '^7656119[0-9]{10}$'`),
    readForMembers("players_read"),
  ],
).enableRLS();

/**
 * Identidade do TeamSpeak de cada jogador, confirmada por um código enviado
 * pelo próprio TS. Sem política: só o servidor lê e escreve.
 */
export const teamspeakLinks = pgTable("teamspeak_links", {
  playerId: uuid("player_id")
    .primaryKey()
    .references(() => players.id, { onDelete: "cascade" }),
  /** ID exclusivo do TS. Nulo enquanto o primeiro código não foi confirmado. */
  uid: text("uid").unique(),
  nickname: text("nickname"),
  linkedAt: timestamp("linked_at", { withTimezone: true }),
  /** Ligação em andamento. */
  pendingUid: text("pending_uid"),
  codeHash: text("code_hash"),
  codeSentAt: timestamp("code_sent_at", { withTimezone: true }),
  attempts: smallint("attempts").notNull().default(0),
}).enableRLS();

/**
 * O TeamSpeak ligado ao site (uma linha só). Guarda apenas o usuário restrito
 * que o site criou, nunca a senha de administrador. Sem política: só o servidor lê.
 */
export const teamspeakServer = pgTable(
  "teamspeak_server",
  {
    id: smallint("id").primaryKey().default(1),
    host: text("host").notNull(),
    voicePort: integer("voice_port").notNull(),
    queryPort: integer("query_port").notNull(),
    /** Servidor virtual dentro da instância. */
    sid: integer("sid").notNull(),
    login: text("login").notNull(),
    passwordEnc: text("password_enc").notNull(),
    connectedAt: timestamp("connected_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [check("teamspeak_server_single_row", sql`${t.id} = 1`)],
).enableRLS();

export const invites = pgTable(
  "invites",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    /** SHA-256 do código. O código em si só existe no link enviado. */
    codeHash: text("code_hash").notNull().unique(),
    role: playerRole("role").notNull().default("member"),
    /** Nulo só no convite inicial do primeiro admin, criado direto no banco. */
    createdBy: uuid("created_by").references(() => players.id),
    usedBy: uuid("used_by").references(() => players.id),
    usedAt: timestamp("used_at", { withTimezone: true }),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [
    index("invites_created_by_idx").on(t.createdBy),
    index("invites_used_by_idx").on(t.usedBy),
  ],
  // Sem política: só o servidor lê e escreve.
).enableRLS();

/**
 * "Pedir acesso": quem ainda não tem conta deixa nick e e-mail e um admin
 * aprova ou recusa em /admin/pedidos. Aprovar cria um convite (invite_id) já
 * amarrado a este e-mail. Decididos há mais de 90 dias são apagados.
 */
export const accessRequests = pgTable(
  "access_requests",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    nickname: text("nickname").notNull(),
    /** Sempre em minúsculas (emailSchema). */
    email: text("email").notNull(),
    /** Recado opcional, ex.: "amigo do Fulano". */
    message: text("message"),
    status: text("status").notNull().default("pending"),
    decidedBy: uuid("decided_by").references(() => players.id, { onDelete: "set null" }),
    decidedAt: timestamp("decided_at", { withTimezone: true }),
    inviteId: uuid("invite_id").references(() => invites.id, { onDelete: "set null" }),
    /** Quando o e-mail com o link saiu. Nulo = não saiu, o admin manda o link. */
    emailedAt: timestamp("emailed_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [
    // Um pedido em aberto por e-mail.
    uniqueIndex("access_requests_pending_email_idx").on(t.email).where(sql`${t.status} = 'pending'`),
    index("access_requests_status_idx").on(t.status, t.createdAt),
    index("access_requests_invite_idx").on(t.inviteId),
    index("access_requests_decided_by_idx").on(t.decidedBy),
    check("access_requests_status", sql`${t.status} in ('pending', 'approved', 'rejected')`),
    check("access_requests_decided", sql`(${t.status} = 'pending') = (${t.decidedAt} is null)`),
    check("access_requests_nickname_len", sql`char_length(${t.nickname}) between 2 and 24`),
    check("access_requests_email_len", sql`char_length(${t.email}) <= 254`),
    check("access_requests_message_len", sql`char_length(coalesce(${t.message}, '')) <= 200`),
  ],
  // Sem política: só o servidor lê e escreve.
).enableRLS();

// ---------- Catálogo ----------

export const seasons = pgTable(
  "seasons",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    name: text("name").notNull(),
    startsAt: timestamp("starts_at", { withTimezone: true }).notNull(),
    endsAt: timestamp("ends_at", { withTimezone: true }),
    isActive: boolean("is_active").notNull().default(false),
    /** Primeiro colocado, gravado quando o admin encerra a temporada. */
    championId: uuid("champion_id").references(() => players.id),
    createdAt: createdAt(),
  },
  (t) => [
    // No máximo uma temporada ativa.
    uniqueIndex("seasons_one_active_idx").on(t.isActive).where(sql`${t.isActive}`),
    index("seasons_champion_idx").on(t.championId),
    readForMembers("seasons_read"),
  ],
).enableRLS();

export const maps = pgTable(
  "maps",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    slug: text("slug").notNull().unique(),
    name: text("name").notNull(),
    imageUrl: text("image_url"),
    inPool: boolean("in_pool").notNull().default(true),
  },
  () => [readForMembers("maps_read")],
).enableRLS();

/** Servidor próprio da comunidade. Senha criptografada (AES-256-GCM) pela aplicação. */
export const gameServers = pgTable(
  "game_servers",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    name: text("name").notNull(),
    host: text("host").notNull(),
    port: integer("port").notNull().default(27015),
    passwordEnc: text("password_enc"),
    /** Senha RCON nativa, criptografada. Usada só para mandar o comando que carrega a partida. */
    rconPasswordEnc: text("rcon_password_enc"),
    isActive: boolean("is_active").notNull().default(true),
    createdAt: createdAt(),
  },
  (t) => [check("game_servers_port_range", sql`${t.port} between 1 and 65535`)],
  // Sem política: IP e senha saem só pelo servidor, e só para quem está no lobby.
).enableRLS();

// ---------- Lobbies e partidas ----------

export const lobbies = pgTable(
  "lobbies",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    /** Só organizer/admin criam lobby (checado no servidor). */
    createdBy: uuid("created_by")
      .notNull()
      .references(() => players.id),
    seasonId: uuid("season_id").references(() => seasons.id),
    serverId: uuid("server_id").references(() => gameServers.id),
    status: lobbyStatus("status").notNull().default("open"),
    format: matchFormat("format").notNull().default("bo1"),
    maxPlayers: smallint("max_players").notNull().default(10),
    scheduledAt: timestamp("scheduled_at", { withTimezone: true }),
    /**
     * Partida de treino: mesmo fluxo (times, veto, servidor, placar), mas não
     * mexe em nota, patente, ranking, temporada, conquistas nem punições.
     */
    practice: boolean("practice").notNull().default(false),
    /**
     * "Bora mais uma": lobby de onde vieram os jogadores deste. Eles entram
     * sem ter clicado, então aqui quem não confirma só perde a vaga (sem falta).
     */
    rematchOf: uuid("rematch_of").references((): AnyPgColumn => lobbies.id, { onDelete: "set null" }),
    createdAt: createdAt(),
  },
  (t) => [
    index("lobbies_status_idx").on(t.status),
    index("lobbies_rematch_of_idx").on(t.rematchOf),
    check("lobbies_practice_no_season", sql`not ${t.practice} or ${t.seasonId} is null`),
    index("lobbies_created_by_idx").on(t.createdBy),
    index("lobbies_season_idx").on(t.seasonId),
    index("lobbies_server_idx").on(t.serverId),
    readForMembers("lobbies_read"),
  ],
).enableRLS();

export const lobbyPlayers = pgTable(
  "lobby_players",
  {
    lobbyId: uuid("lobby_id")
      .notNull()
      .references(() => lobbies.id, { onDelete: "cascade" }),
    playerId: uuid("player_id")
      .notNull()
      .references(() => players.id),
    joinedAt: timestamp("joined_at", { withTimezone: true }).notNull().defaultNow(),
    waitlist: boolean("waitlist").notNull().default(false),
    /** Check-in: prazo para confirmar presença (nulo = check-in ainda não começou). */
    checkinDueAt: timestamp("checkin_due_at", { withTimezone: true }),
    /** Quando a pessoa confirmou presença. */
    checkedInAt: timestamp("checked_in_at", { withTimezone: true }),
  },
  (t) => [
    primaryKey({ columns: [t.lobbyId, t.playerId] }),
    index("lobby_players_player_idx").on(t.playerId),
    readForMembers("lobby_players_read"),
  ],
).enableRLS();

export const matches = pgTable(
  "matches",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    lobbyId: uuid("lobby_id")
      .notNull()
      .unique()
      .references(() => lobbies.id),
    seasonId: uuid("season_id").references(() => seasons.id),
    format: matchFormat("format").notNull(),
    captainA: uuid("captain_a").references(() => players.id),
    captainB: uuid("captain_b").references(() => players.id),
    /** Time sorteado para começar o veto. */
    vetoStarts: teamSide("veto_starts"),
    winner: teamSide("winner"),
    /** Chance de vitória do time A prevista no balanceamento (0 a 1). */
    predictedWinA: doublePrecision("predicted_win_a"),
    /** Id numérico da partida no MatchZy (o plugin só aceita número). */
    serverMatchId: bigserial("server_match_id", { mode: "number" }).notNull().unique(),
    /** Quando o site mandou a partida para o servidor (MatchZy). */
    serverLoadedAt: timestamp("server_loaded_at", { withTimezone: true }),
    /** Placar ao vivo mandado pelo servidor a cada round (mapa 1, 2, 3). */
    liveMap: smallint("live_map"),
    liveRound: smallint("live_round"),
    liveScoreA: smallint("live_score_a"),
    liveScoreB: smallint("live_score_b"),
    /** Último evento do MatchZy aceito para esta partida (mostra que o servidor está falando com o site). */
    serverEventAt: timestamp("server_event_at", { withTimezone: true }),
    /** Segundos por jogada no veto (0 = sem timer). Estourou: o sistema joga sozinho. */
    vetoTurnSeconds: smallint("veto_turn_seconds").notNull().default(30),
    /** Quando começou a vez atual do veto (base do timer). */
    vetoTurnStartedAt: timestamp("veto_turn_started_at", { withTimezone: true }),
    startedAt: timestamp("started_at", { withTimezone: true }),
    finishedAt: timestamp("finished_at", { withTimezone: true }),
    /** Copiado do lobby: treino não conta para nota, ranking nem temporada. */
    practice: boolean("practice").notNull().default(false),
    /**
     * "Partida liberada": gravado uma vez só (trava contra liberar duas vezes).
     * A partir daqui a experiência vai para /partidas/[id].
     */
    releasedAt: timestamp("released_at", { withTimezone: true }),
    releasedBy: uuid("released_by").references(() => players.id, { onDelete: "set null" }),
    /** Como os times foram montados: balanceado (automático) ou draft dos capitães. */
    teamMode: text("team_mode").notNull().default("balanced"),
    /**
     * Última leitura do servidor por RCON (get5_status + status_json): estado
     * do MatchZy e quem está conectado. Ver src/lib/server-state.ts.
     */
    serverState: jsonb("server_state"),
    serverPolledAt: timestamp("server_polled_at", { withTimezone: true }),
    /** Quem já foi levado ao canal do time no TeamSpeak. Ver TsState em src/lib/teamspeak-db.ts. */
    tsState: jsonb("ts_state"),
    createdAt: createdAt(),
  },
  (t) => [
    index("matches_season_idx").on(t.seasonId),
    check("matches_team_mode", sql`${t.teamMode} in ('balanced', 'draft')`),
    index("matches_released_by_idx").on(t.releasedBy),
    check("matches_practice_no_season", sql`not ${t.practice} or ${t.seasonId} is null`),
    index("matches_captain_a_idx").on(t.captainA),
    index("matches_captain_b_idx").on(t.captainB),
    check("matches_veto_turn_seconds", sql`${t.vetoTurnSeconds} = 0 or ${t.vetoTurnSeconds} between 10 and 300`),
    readForMembers("matches_read"),
  ],
).enableRLS();

export const matchPlayers = pgTable(
  "match_players",
  {
    matchId: uuid("match_id")
      .notNull()
      .references(() => matches.id, { onDelete: "cascade" }),
    playerId: uuid("player_id")
      .notNull()
      .references(() => players.id),
    team: teamSide("team").notNull(),
    muBefore: doublePrecision("mu_before").notNull(),
    sigmaBefore: doublePrecision("sigma_before").notNull(),
    muAfter: doublePrecision("mu_after"),
    sigmaAfter: doublePrecision("sigma_after"),
    /**
     * Fator do Impacto usado no ganho/perda de nota (0,85 a 1,15). Nulo = 1:
     * partida sem stats ou anterior ao ajuste (RH-BL-45). Gravado no
     * encerramento para a correção e a temporada repetirem a mesma conta.
     */
    perfFactor: doublePrecision("perf_factor"),
    kills: smallint("kills"),
    deaths: smallint("deaths"),
    assists: smallint("assists"),
    adr: numeric("adr", { precision: 5, scale: 1 }),
    hsPct: numeric("hs_pct", { precision: 4, scale: 1 }),
  },
  (t) => [
    primaryKey({ columns: [t.matchId, t.playerId] }),
    index("match_players_player_idx").on(t.playerId),
    check(
      "match_players_perf_factor",
      sql`${t.perfFactor} is null or (${t.perfFactor} >= 0.5 and ${t.perfFactor} <= 1.5)`,
    ),
    check(
      "match_players_stats_nonneg",
      sql`coalesce(${t.kills},0) >= 0 and coalesce(${t.deaths},0) >= 0 and coalesce(${t.assists},0) >= 0`,
    ),
    readForMembers("match_players_read"),
  ],
).enableRLS();

/**
 * Complete: vaga de um jogador que não entrou (ou caiu) na partida. Capitão ou
 * admin pede (requested_at) e quem clicar primeiro em Completar entra no lugar
 * (in_player_id), sem cancelar a partida. A vaga também nasce sozinha quando o
 * jogador sai por não entrar a tempo (ainda espera o pedido).
 */
export const matchSubstitutions = pgTable(
  "match_substitutions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    matchId: uuid("match_id")
      .notNull()
      .references(() => matches.id, { onDelete: "cascade" }),
    team: teamSide("team").notNull(),
    outPlayerId: uuid("out_player_id")
      .notNull()
      .references(() => players.id),
    inPlayerId: uuid("in_player_id").references(() => players.id),
    requestedBy: uuid("requested_by").references(() => players.id),
    requestedAt: timestamp("requested_at", { withTimezone: true }),
    filledAt: timestamp("filled_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("match_substitutions_out_unique").on(t.matchId, t.outPlayerId),
    index("match_substitutions_in_idx").on(t.inPlayerId),
    index("match_substitutions_out_idx").on(t.outPlayerId),
    index("match_substitutions_requested_by_idx").on(t.requestedBy),
    check(
      "match_substitutions_filled",
      sql`(${t.filledAt} is null) = (${t.inPlayerId} is null) and (${t.filledAt} is null or ${t.requestedAt} is not null)`,
    ),
    readForMembers("match_substitutions_read"),
  ],
).enableRLS();

export const matchMaps = pgTable(
  "match_maps",
  {
    matchId: uuid("match_id")
      .notNull()
      .references(() => matches.id, { onDelete: "cascade" }),
    order: smallint("order").notNull(),
    mapId: uuid("map_id")
      .notNull()
      .references(() => maps.id),
    pickedBy: teamSide("picked_by"),
    teamAStartSide: csSide("team_a_start_side"),
    scoreA: smallint("score_a"),
    scoreB: smallint("score_b"),
  },
  (t) => [
    primaryKey({ columns: [t.matchId, t.order] }),
    index("match_maps_map_idx").on(t.mapId),
    readForMembers("match_maps_read"),
  ],
).enableRLS();

/**
 * Stats de cada jogador em cada mapa, vindas do MatchZy (evento round_end traz
 * o acumulado do mapa; a última versão sobrescreve a anterior).
 */
export const matchPlayerMapStats = pgTable(
  "match_player_map_stats",
  {
    matchId: uuid("match_id")
      .notNull()
      .references(() => matches.id, { onDelete: "cascade" }),
    mapOrder: smallint("map_order").notNull(),
    playerId: uuid("player_id")
      .notNull()
      .references(() => players.id),
    kills: smallint("kills").notNull().default(0),
    deaths: smallint("deaths").notNull().default(0),
    assists: smallint("assists").notNull().default(0),
    damage: integer("damage").notNull().default(0),
    headshotKills: smallint("headshot_kills").notNull().default(0),
    roundsPlayed: smallint("rounds_played").notNull().default(0),
    mvps: smallint("mvps").notNull().default(0),
    /** Rounds em que o jogador matou os 5 adversários (campo "5k" do MatchZy). */
    aces: smallint("aces").notNull().default(0),
    /** Rounds com exatamente 1, 2, 3 e 4 abates ("1k".."4k" do MatchZy). */
    k1: smallint("k1").notNull().default(0),
    k2: smallint("k2").notNull().default(0),
    k3: smallint("k3").notNull().default(0),
    k4: smallint("k4").notNull().default(0),
    /** Primeiro abate / primeira morte do round (soma de T e CT). */
    firstKills: smallint("first_kills").notNull().default(0),
    firstDeaths: smallint("first_deaths").notNull().default(0),
    /** Rounds com kill, assist, sobrevivência ou trade (KAST). */
    kastRounds: smallint("kast_rounds").notNull().default(0),
    /** Clutches vencidos (1v1 a 1v5 somados). */
    clutchesWon: smallint("clutches_won").notNull().default(0),
    utilityDamage: integer("utility_damage").notNull().default(0),
    flashAssists: smallint("flash_assists").notNull().default(0),
    tradeKills: smallint("trade_kills").notNull().default(0),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.matchId, t.mapOrder, t.playerId] }),
    index("match_player_map_stats_player_idx").on(t.playerId),
    readForMembers("match_player_map_stats_read"),
  ],
).enableRLS();

/**
 * Classificação final de uma temporada, congelada quando o admin a encerra.
 * Enquanto a temporada está ativa a classificação é calculada na hora.
 */
export const seasonStandings = pgTable(
  "season_standings",
  {
    seasonId: uuid("season_id")
      .notNull()
      .references(() => seasons.id, { onDelete: "cascade" }),
    playerId: uuid("player_id")
      .notNull()
      .references(() => players.id),
    /** Nulo para quem não atingiu o mínimo de partidas para classificar. */
    position: smallint("position"),
    rating: doublePrecision("rating").notNull(),
    played: smallint("played").notNull(),
    wins: smallint("wins").notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.seasonId, t.playerId] }),
    index("season_standings_player_idx").on(t.playerId),
    readForMembers("season_standings_read"),
  ],
).enableRLS();

export const vetoActions = pgTable(
  "veto_actions",
  {
    matchId: uuid("match_id")
      .notNull()
      .references(() => matches.id, { onDelete: "cascade" }),
    step: smallint("step").notNull(),
    team: teamSide("team").notNull(),
    kind: vetoKind("kind").notNull(),
    mapId: uuid("map_id")
      .notNull()
      .references(() => maps.id),
    side: csSide("side"),
    /** Nulo quando o sistema agiu sozinho (tempo esgotado). */
    actorId: uuid("actor_id").references(() => players.id),
    createdAt: createdAt(),
  },
  (t) => [
    primaryKey({ columns: [t.matchId, t.step] }),
    // Um mapa não é banido nem escolhido duas vezes na mesma partida.
    uniqueIndex("veto_actions_map_once_idx")
      .on(t.matchId, t.mapId)
      .where(sql`${t.kind} in ('ban', 'pick')`),
    index("veto_actions_actor_idx").on(t.actorId),
    index("veto_actions_map_idx").on(t.mapId),
    readForMembers("veto_actions_read"),
  ],
).enableRLS();

export const ratingHistory = pgTable(
  "rating_history",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    playerId: uuid("player_id")
      .notNull()
      .references(() => players.id),
    matchId: uuid("match_id")
      .notNull()
      .references(() => matches.id, { onDelete: "cascade" }),
    seasonId: uuid("season_id").references(() => seasons.id),
    mu: doublePrecision("mu").notNull(),
    sigma: doublePrecision("sigma").notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    index("rating_history_player_idx").on(t.playerId, t.createdAt),
    index("rating_history_match_idx").on(t.matchId),
    index("rating_history_season_idx").on(t.seasonId),
    readForMembers("rating_history_read"),
  ],
).enableRLS();

export const auditLog = pgTable(
  "audit_log",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    // SET NULL: excluir um jogador não apaga o histórico; actor_name guarda o apelido.
    actorId: uuid("actor_id").references(() => players.id, { onDelete: "set null" }),
    actorName: text("actor_name"),
    action: text("action").notNull(),
    entity: text("entity").notNull(),
    entityId: text("entity_id"),
    data: jsonb("data"),
    createdAt: createdAt(),
  },
  (t) => [
    index("audit_log_entity_idx").on(t.entity, t.entityId),
    index("audit_log_actor_idx").on(t.actorId),
    index("audit_log_created_idx").on(t.createdAt),
  ],
  // Sem política: só o servidor (e admins via painel) acessa.
).enableRLS();

/**
 * Eventos recebidos do MatchZy. O plugin não reenvia o que falhou e às vezes
 * manda o mesmo evento duas vezes: o hash do corpo barra o repetido. Guarda o
 * corpo só de map_result e series_end (dá para reprocessar sem pesar o banco).
 */
export const matchzyEvents = pgTable(
  "matchzy_events",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    serverMatchId: bigint("server_match_id", { mode: "number" }).notNull(),
    event: text("event").notNull(),
    mapNumber: smallint("map_number"),
    roundNumber: smallint("round_number"),
    bodyHash: text("body_hash").notNull().unique(),
    payload: jsonb("payload"),
    result: text("result"),
    receivedAt: createdAt(),
  },
  (t) => [
    index("matchzy_events_match_idx").on(t.serverMatchId, t.receivedAt),
    check("matchzy_events_event_len", sql`char_length(${t.event}) <= 40`),
    check("matchzy_events_result_len", sql`char_length(coalesce(${t.result}, '')) <= 300`),
  ],
  // Sem política: só o servidor (via DATABASE_URL) lê e grava.
).enableRLS();

// ---------- Check-in e punições ----------

/**
 * Configuração da comunidade (uma linha só, id = 1). Valores padrão pensados
 * para a Resenha; o admin muda em /admin/comprometimento.
 */
export const communitySettings = pgTable(
  "community_settings",
  {
    id: smallint("id").primaryKey().default(1),
    /** Minutos que cada jogador tem para confirmar presença. */
    checkinWindowMinutes: smallint("checkin_window_minutes").notNull().default(5),
    /** Em lobby com horário marcado, o check-in abre esses minutos antes. */
    checkinLeadMinutes: smallint("checkin_lead_minutes").notNull().default(15),
    /** Faltas (no-show/abandono) mais antigas que isso deixam de contar. */
    strikeWindowDays: smallint("strike_window_days").notNull().default(30),
    /** Escada: 1ª falta, 2ª, 3ª... em horas de suspensão (0 = só advertência). */
    ladderHours: integer("ladder_hours").array().notNull().default(sql`'{0,24,72,168}'::integer[]`),
    updatedBy: uuid("updated_by").references(() => players.id),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check("community_settings_singleton", sql`${t.id} = 1`),
    check("community_settings_checkin_window", sql`${t.checkinWindowMinutes} between 1 and 60`),
    check("community_settings_checkin_lead", sql`${t.checkinLeadMinutes} between 0 and 240`),
    check("community_settings_strike_window", sql`${t.strikeWindowDays} between 1 and 365`),
    index("community_settings_updated_by_idx").on(t.updatedBy),
    readForMembers("community_settings_read"),
  ],
).enableRLS();

/**
 * Faltas (no-show/abandono) que tiram pontos do Nível de Comprometimento.
 * Advertência/suspensão é só histórico antigo (PR 22). Nada é apagado: anular vira revokedAt.
 */
export const penalties = pgTable(
  "penalties",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    playerId: uuid("player_id")
      .notNull()
      .references(() => players.id, { onDelete: "cascade" }),
    kind: penaltyKind("kind").notNull(),
    reason: penaltyReason("reason").notNull(),
    lobbyId: uuid("lobby_id").references(() => lobbies.id, { onDelete: "set null" }),
    note: text("note"),
    startsAt: timestamp("starts_at", { withTimezone: true }).notNull().defaultNow(),
    /** Fim da suspensão. Nulo em advertência. */
    endsAt: timestamp("ends_at", { withTimezone: true }),
    /** Nulo quando o sistema aplicou sozinho (check-in perdido). */
    createdBy: uuid("created_by").references(() => players.id),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    revokedBy: uuid("revoked_by").references(() => players.id),
    revokeNote: text("revoke_note"),
    createdAt: createdAt(),
  },
  (t) => [
    index("penalties_player_idx").on(t.playerId, t.createdAt),
    index("penalties_lobby_idx").on(t.lobbyId),
    index("penalties_created_by_idx").on(t.createdBy),
    index("penalties_revoked_by_idx").on(t.revokedBy),
    check("penalties_note_len", sql`char_length(coalesce(${t.note}, '')) <= 300`),
    check("penalties_revoke_note_len", sql`char_length(coalesce(${t.revokeNote}, '')) <= 300`),
    check(
      "penalties_kind_ends",
      sql`(${t.kind} = 'warning' and ${t.endsAt} is null) or (${t.kind} = 'suspension' and ${t.endsAt} > ${t.startsAt})`,
    ),
  ],
  // Sem política: histórico de punição só sai pelo servidor (o próprio jogador e organizadores).
).enableRLS();

/**
 * Tentativas de login que falharam, para frear quem tenta adivinhar senha.
 * Guarda só hashes (HMAC) do e-mail e do IP, nunca o valor puro.
 * Sem política: só o servidor acessa.
 */
export const loginAttempts = pgTable(
  "login_attempts",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    keyHash: text("key_hash").notNull(),
    createdAt: createdAt(),
  },
  (t) => [index("login_attempts_key_idx").on(t.keyHash, t.createdAt)],
).enableRLS();

// ---------- Avisos (sininho) ----------

/** Tipo do aviso: decide o ícone e permite filtrar/limpar por tipo. */
export const notificationKind = pgEnum("notification_kind", [
  "lobby_open",
  "lobby_cancelled",
  "lobby_kicked",
  "waitlist_promoted",
  "checkin_started",
  "teams_ready",
  "match_released",
  "match_finished",
  "achievement",
  "penalty",
  "penalty_revoked",
  "agenda_full",
  "access_request",
]);

/**
 * Avisos de cada jogador. Só o servidor escreve. No navegador, cada um lê
 * apenas os próprios (RLS por player_id), inclusive pelo Realtime, que
 * respeita a mesma política. Avisos antigos são apagados depois de 30 dias.
 */
export const notifications = pgTable(
  "notifications",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    playerId: uuid("player_id")
      .notNull()
      .references(() => players.id, { onDelete: "cascade" }),
    kind: notificationKind("kind").notNull(),
    title: text("title").notNull(),
    body: text("body"),
    /** Caminho interno do site (sempre começa com "/"). */
    href: text("href"),
    readAt: timestamp("read_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [
    index("notifications_player_idx").on(t.playerId, t.createdAt),
    check("notifications_title_len", sql`char_length(${t.title}) <= 120`),
    check("notifications_body_len", sql`char_length(coalesce(${t.body}, '')) <= 300`),
    check("notifications_href_internal", sql`${t.href} is null or ${t.href} ~ '^/[^/]'`),
    pgPolicy("notifications_read_own", {
      for: "select",
      to: authenticatedRole,
      using: sql`${t.playerId} = (select private.current_player_id())`,
    }),
  ],
).enableRLS();

// ---------- Agenda de disponibilidade (substitui a enquete "Mix hj") ----------

/**
 * Voto de disponibilidade: "posso jogar no dia X às Yh". A agenda existe
 * sozinha todo dia (ninguém cria), cada voto é uma linha. Votar NÃO garante
 * vaga: a vaga é de quem entra no lobby que o organizador abre para o horário.
 * Só o servidor escreve; membros leem (a enquete do WhatsApp já era pública
 * no grupo) e o Realtime avisa a página quando alguém marca/desmarca.
 */
export const availabilityVotes = pgTable(
  "availability_votes",
  {
    /** Dia no fuso de Brasília. */
    day: date("day").notNull(),
    /** Hora cheia de início, no fuso de Brasília (15 = 15h). */
    hour: smallint("hour").notNull(),
    playerId: uuid("player_id")
      .notNull()
      .references(() => players.id, { onDelete: "cascade" }),
    createdAt: createdAt(),
  },
  (t) => [
    primaryKey({ columns: [t.day, t.hour, t.playerId] }),
    index("availability_votes_player_idx").on(t.playerId),
    check("availability_votes_hour", sql`${t.hour} between 0 and 23`),
    readForMembers("availability_votes_read"),
  ],
).enableRLS();

// ---------- Links da comunidade (/comunidade) ----------

/**
 * O que ficava na descrição do grupo do WhatsApp: TeamSpeak, servidor de
 * mix/treino, vídeos de como entrar, grupo da Steam, etc. O admin edita em
 * /admin/comunidade. Tem senha de sala e IP, então não fica no código (o
 * repositório é público) e não tem política: só o servidor lê, e a página
 * só mostra para quem está logado.
 */
export const communityLinks = pgTable(
  "community_links",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    /** Bloco da página: teamspeak, servidor ou comunidade (ver src/lib/community-links.ts). */
    section: text("section").notNull(),
    /** copy (texto para copiar), password (senha escondida), link (botão) ou video (YouTube). */
    kind: text("kind").notNull(),
    label: text("label").notNull(),
    /** Texto mostrado/copiado (endereço, comando, senha). */
    value: text("value"),
    /** Para onde o botão leva (https://, steam:// ou ts3server://). */
    url: text("url"),
    note: text("note"),
    position: smallint("position").notNull().default(0),
    updatedBy: uuid("updated_by").references(() => players.id, { onDelete: "set null" }),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("community_links_section_idx").on(t.section, t.position),
    index("community_links_updated_by_idx").on(t.updatedBy),
    check("community_links_section", sql`${t.section} in ('teamspeak', 'servidor', 'comunidade')`),
    check("community_links_kind", sql`${t.kind} in ('copy', 'password', 'link', 'video')`),
    check("community_links_label_len", sql`char_length(${t.label}) between 1 and 80`),
    check("community_links_value_len", sql`char_length(coalesce(${t.value}, '')) <= 200`),
    check("community_links_url_len", sql`char_length(coalesce(${t.url}, '')) <= 500`),
    check("community_links_note_len", sql`char_length(coalesce(${t.note}, '')) <= 200`),
    check("community_links_has_content", sql`${t.value} is not null or ${t.url} is not null`),
  ],
  // Sem política: só o servidor (via DATABASE_URL) lê e grava.
).enableRLS();

/**
 * Demos (GOTV) das partidas. O arquivo fica no Cloudflare R2: o MatchZy manda
 * para o Worker (cloudflare/demos), que grava e avisa o site. Aqui só fica a
 * referência; o R2 apaga o arquivo depois de DEMO_RETENTION_DAYS.
 */
export const matchDemos = pgTable(
  "match_demos",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    serverMatchId: bigint("server_match_id", { mode: "number" }).notNull(),
    /** Número do mapa como o MatchZy manda (começa do 0). */
    mapNumber: smallint("map_number").notNull(),
    /** Chave do objeto no R2. */
    objectKey: text("object_key").notNull(),
    sizeBytes: bigint("size_bytes", { mode: "number" }).notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("match_demos_map_unique").on(t.serverMatchId, t.mapNumber),
    check("match_demos_key_len", sql`char_length(${t.objectKey}) <= 200`),
  ],
  // Sem política: só o servidor (via DATABASE_URL) lê e grava.
).enableRLS();

// ---------- Página da partida: linha do tempo ----------

/**
 * Linha do tempo da partida (página /partidas/[id]): liberação, conexões
 * vistas pelo RCON e eventos do MatchZy. `dedupeKey` deixa a gravação
 * idempotente (evento repetido ou fora de ordem não vira linha duplicada).
 */
export const matchEvents = pgTable(
  "match_events",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    matchId: uuid("match_id")
      .notNull()
      .references(() => matches.id, { onDelete: "cascade" }),
    kind: text("kind").notNull(),
    playerId: uuid("player_id").references(() => players.id, { onDelete: "set null" }),
    detail: text("detail"),
    dedupeKey: text("dedupe_key").notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("match_events_dedupe").on(t.matchId, t.dedupeKey),
    index("match_events_match_idx").on(t.matchId, t.createdAt),
    index("match_events_player_idx").on(t.playerId),
    check("match_events_kind_len", sql`char_length(${t.kind}) <= 40`),
    check("match_events_detail_len", sql`char_length(coalesce(${t.detail}, '')) <= 200`),
    readForMembers("match_events_read"),
  ],
).enableRLS();

// ---------- Draft dos capitães ----------

/**
 * Estado do draft (público para os membros). Os números do par ou ímpar só
 * aparecem aqui depois que os dois capitães escolheram; até lá ficam em
 * match_draft_choices, que não tem política de leitura.
 */
export const matchDrafts = pgTable(
  "match_drafts",
  {
    matchId: uuid("match_id")
      .primaryKey()
      .references(() => matches.id, { onDelete: "cascade" }),
    /** parity = par ou ímpar; picking = escolhas; done = times completos. */
    phase: text("phase").notNull().default("parity"),
    /** Rodada do par ou ímpar (sobe quando o organizador reinicia). */
    round: smallint("round").notNull().default(1),
    /** Time que ficou com "par" (sorteado pelo servidor). */
    evenTeam: teamSide("even_team").notNull(),
    chosenA: boolean("chosen_a").notNull().default(false),
    chosenB: boolean("chosen_b").notNull().default(false),
    numberA: smallint("number_a"),
    numberB: smallint("number_b"),
    firstPick: teamSide("first_pick"),
    revealedAt: timestamp("revealed_at", { withTimezone: true }),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  () => [
    check("match_drafts_phase", sql`phase in ('parity', 'picking', 'done')`),
    check("match_drafts_numbers", sql`coalesce(number_a, 1) between 1 and 5 and coalesce(number_b, 1) between 1 and 5`),
    readForMembers("match_drafts_read"),
  ],
).enableRLS();

/** Número secreto de cada capitão em cada rodada do par ou ímpar. */
export const matchDraftChoices = pgTable(
  "match_draft_choices",
  {
    matchId: uuid("match_id")
      .notNull()
      .references(() => matches.id, { onDelete: "cascade" }),
    round: smallint("round").notNull(),
    team: teamSide("team").notNull(),
    playerId: uuid("player_id").references(() => players.id, { onDelete: "set null" }),
    number: smallint("number").notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    primaryKey({ columns: [t.matchId, t.round, t.team] }),
    index("match_draft_choices_player_idx").on(t.playerId),
    check("match_draft_choices_number", sql`${t.number} between 1 and 5`),
  ],
  // Sem política: só o servidor lê (sigilo até os dois escolherem).
).enableRLS();

/** Cada escolha do draft, em ordem. */
export const matchDraftPicks = pgTable(
  "match_draft_picks",
  {
    matchId: uuid("match_id")
      .notNull()
      .references(() => matches.id, { onDelete: "cascade" }),
    pickNo: smallint("pick_no").notNull(),
    team: teamSide("team").notNull(),
    playerId: uuid("player_id")
      .notNull()
      .references(() => players.id),
    pickedBy: uuid("picked_by").references(() => players.id, { onDelete: "set null" }),
    createdAt: createdAt(),
  },
  (t) => [
    primaryKey({ columns: [t.matchId, t.pickNo] }),
    uniqueIndex("match_draft_picks_player").on(t.matchId, t.playerId),
    index("match_draft_picks_player_idx").on(t.playerId),
    index("match_draft_picks_picked_by_idx").on(t.pickedBy),
    readForMembers("match_draft_picks_read"),
  ],
).enableRLS();
