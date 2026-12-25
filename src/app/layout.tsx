import { lerRecado } from "@/lib/recado";
import { fixedSiteUrl } from "@/lib/site-url";
import type { Metadata, Viewport } from "next";
import Link from "next/link";
import { Geist, Geist_Mono, Permanent_Marker, Saira_Condensed } from "next/font/google";
import "./globals.css";
import { BackButton } from "@/components/back-button";
import { Header } from "@/components/header";
import { RecadoCard } from "@/components/recado";
import { RouteProgress } from "@/components/route-progress";
import { Splash } from "@/components/splash";
import { INSTALL_CAPTURE_SCRIPT } from "@/components/install-app";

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

export default async function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="pt-BR"
      className={`${geistSans.variable} ${geistMono.variable} ${saira.variable} ${marker.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">
        {/* Guarda o aviso "pode instalar" do navegador antes do React carregar. */}
        <script dangerouslySetInnerHTML={{ __html: INSTALL_CAPTURE_SCRIPT }} />
        <Splash />
        <RouteProgress />
        <Header />
        <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-6 sm:py-8">
          <BackButton />
          {children}
        </main>
        {/* No celular, espaço para o menu fixo de baixo */}
        <footer className="border-t border-zinc-900 pt-5 pb-[calc(5.5rem+env(safe-area-inset-bottom))] text-center md:pb-5">
          <p className="tagline text-meta text-balance text-zinc-400">RØGUE · Resenha CS2 · Competitividade e evolução</p>
          <p className="mt-1 text-meta text-zinc-400">
            <Link href="/privacidade" className="inline-flex min-h-11 items-center hover:text-zinc-100 hover:underline">
              Política de privacidade
            </Link>
          </p>
        </footer>
        <RecadoCard recado={await lerRecado()} />
      </body>
    </html>
  );
}
