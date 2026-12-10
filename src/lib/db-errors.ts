/** true se o erro (ou a causa dele) é violação de unicidade do Postgres. */
export function isUniqueViolation(err: unknown, constraint?: string): boolean {
  let e: unknown = err;
  for (let i = 0; i < 3 && e; i++) {
    const anyE = e as { code?: string; constraint_name?: string; constraint?: string; cause?: unknown };
    if (anyE.code === "23505") {
      return !constraint || anyE.constraint_name === constraint || anyE.constraint === constraint;
    }
    e = anyE.cause;
  }
  return false;
}
