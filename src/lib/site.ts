import "server-only";
import { headers } from "next/headers";
import { fixedSiteUrl } from "./site-url";

/** Origem pública do site (para montar links de convite, e-mails e MatchZy). */
export async function siteOrigin(): Promise<string> {
  const fixed = fixedSiteUrl();
  if (fixed) return fixed;
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000";
  const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
  return `${proto}://${host}`;
}
