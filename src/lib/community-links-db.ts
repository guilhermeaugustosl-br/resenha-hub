import { asc } from "drizzle-orm";
import * as schema from "@/db/schema";
import type { CommunityLink } from "./community-links";
import type { AnyDb } from "./lobby-db";

/** Tabela ainda não existe (migração 0022 não aplicada). */
function isMissingTable(err: unknown): boolean {
  let e: unknown = err;
  for (let i = 0; i < 3 && e; i++) {
    if ((e as { code?: string }).code === "42P01") return true;
    e = (e as { cause?: unknown }).cause;
  }
  return false;
}

/** null = migração ainda não aplicada; a página mostra um aviso em vez de quebrar. */
export async function listCommunityLinks(db: AnyDb): Promise<CommunityLink[] | null> {
  const t = schema.communityLinks;
  try {
    const rows = await db
      .select({
        id: t.id,
        section: t.section,
        kind: t.kind,
        label: t.label,
        value: t.value,
        url: t.url,
        note: t.note,
        position: t.position,
      })
      .from(t)
      .orderBy(asc(t.section), asc(t.position), asc(t.label));
    return rows as CommunityLink[];
  } catch (err) {
    if (isMissingTable(err)) return null;
    throw err;
  }
}
