export type FormState = {
  error?: string;
  fields?: Record<string, string>;
  ok?: string;
  /** Link de convite gerado (mostrado uma única vez). */
  link?: string;
};
