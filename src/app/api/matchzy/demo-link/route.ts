import { demoConfig, validDemoLink } from "@/lib/demos";

export const dynamic = "force-dynamic";

/**
 * O Worker das demos pergunta aqui se um link de download vale. Assim o
 * segredo que assina os links fica só na Vercel (DEMO_LINK_SECRET) e não
 * precisa ser igual ao do Worker. Responde só 204 (vale) ou 403.
 */
export async function GET(request: Request) {
  const cfg = demoConfig();
  const q = new URL(request.url).searchParams;
  const ok =
    !!cfg &&
    validDemoLink(q.get("key") ?? "", Number(q.get("exp")), q.get("sig") ?? "", cfg.secret);
  return new Response(null, { status: ok ? 204 : 403, headers: { "Cache-Control": "no-store" } });
}
