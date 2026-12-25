/**
 * Quem faz parte da comunidade de verdade: conta de login, status ativo e não
 * é jogador de teste. Regra única dos avisos e da Agenda: quem não passa aqui
 * não conta para o mínimo, não aparece entre os interessados e não é avisado.
 *
 * Suspenso ou excluído continua com os registros no banco; se voltar a ficar
 * ativo, volta a contar.
 */
import { and, eq, isNotNull } from "drizzle-orm";
import { players } from "@/db/schema";

export const isActiveMember = () =>
  and(isNotNull(players.userId), eq(players.status, "active"), eq(players.isTest, false))!;
