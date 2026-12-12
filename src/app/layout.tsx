import { fixedSiteUrl } from "@/lib/site-url";
import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono, Permanent_Marker, Saira_Condensed } from "next/font/google";
import "./globals.css";
import { Header } from "@/components/header";
import { feedbackLinks } from "@/lib/feedback-links";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

/** Títulos e números: condensada, cara de HUD de jogo. */
const saira = Saira_Condensed({
  variable: "--font-saira",
  subsets: ["latin"],
  weight: ["600", "700", "800"],
});

/** Pincel do "RESENHA", usado só no logo e em destaques. */
const marker = Permanent_Marker({
  variable: "--font-marker",
  subsets: ["latin"],
  weight: "400",
});

const siteUrl = fixedSiteUrl();

export const metadata: Metadata = {
  metadataBase: siteUrl ? new URL(siteUrl) : undefined,
  title: "RESENHA HUB",
  description: "Mix competitivo da comunidade Resenha CS2: lobbies, times balanceados, veto de mapas e ranking.",
  applicationName: "RESENHA HUB",
  openGraph: {
    title: "RESENHA HUB",
    description: "Competitividade e evolução. O mix da comunidade Resenha CS2.",
    locale: "pt_BR",
    type: "website",
  },
};

export const viewport: Viewport = {
  themeColor: "#0b0907",
  colorScheme: "dark",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  const feedback = feedbackLinks();
  return (
    <html
      lang="pt-BR"
      className={`${geistSans.variable} ${geistMono.variable} ${saira.variable} ${marker.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">
        <Header />
        <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-6 sm:py-8">{children}</main>
        {/* No celular, espaço para o menu fixo de baixo */}
        <footer className="border-t border-zinc-900 pt-5 pb-[calc(5.5rem+env(safe-area-inset-bottom))] text-center md:pb-5">
          {feedback.length > 0 && (
            <nav aria-label="Fale com a gente" className="mb-3 flex flex-wrap justify-center gap-x-5 gap-y-2 text-sm">
              {feedback.map((l) => (
                <a
                  key={l.key}
                  href={l.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-zinc-400 underline-offset-4 hover:text-amber-300 hover:underline"
                >
                  {l.key === "bug" ? "🐞 " : "💡 "}
                  {l.label}
                  <span className="sr-only"> (abre em nova aba)</span>
                </a>
              ))}
            </nav>
          )}
          <p className="tagline text-[0.65rem] text-zinc-600">Resenha CS2 · Competitividade e evolução</p>
        </footer>
      </body>
    </html>
  );
}
