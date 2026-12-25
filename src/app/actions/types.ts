export type FormState = {
  error?: string;
  fields?: Record<string, string>;
  ok?: string;
  /** Link de convite gerado (mostrado uma única vez). */
  link?: string;
  /** Vários links de convite gerados de uma vez (mostrados uma única vez). */
  links?: string[];
  /** Comando para colar no console do servidor (plano B do RCON). */
  command?: string;
  /** E-mail de uma conta que ainda precisa confirmar (mostra "reenviar"). */
  pendingEmail?: string;
  /** Pedido de acesso aprovado: para quem vai o link e se o e-mail saiu. */
  mailTo?: string;
  emailed?: boolean;
  /** Para onde levar a pessoa depois que deu certo (ex.: página da partida). */
  href?: string;
};
