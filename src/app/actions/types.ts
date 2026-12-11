export type FormState = {
  error?: string;
  fields?: Record<string, string>;
  ok?: string;
  /** Link de convite gerado (mostrado uma única vez). */
  link?: string;
  /** Comando para colar no console do servidor (plano B do RCON). */
  command?: string;
};
