import type { Metadata, Viewport } from "next";
import { Inter, JetBrains_Mono, Newsreader } from "next/font/google";
import { PwaRegistrar } from "@/components/PwaRegistrar";
import { ThemedClerkProvider } from "@/components/ThemedClerkProvider";
import "./globals.css";

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-sans",
  display: "swap",
});

const newsreader = Newsreader({
  subsets: ["latin"],
  variable: "--font-serif",
  style: ["normal", "italic"],
  display: "swap",
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-mono",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Folio Voice — Interactive Visual Article Reader",
  description:
    "Turn AI research blogs and long-form web articles into studio-grade narrated experiences with synced charts, figures, and live word-by-word tracking.",
  manifest: "/manifest.json",
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "Folio Voice",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 5,
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#faf8f4" },
    { media: "(prefers-color-scheme: dark)", color: "#262624" },
  ],
};

const THEME_INIT_SCRIPT = `(function(){try{if(window.localStorage.getItem("folio-theme")==="dark"){document.documentElement.classList.add("dark");}}catch(e){}})();`;

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${inter.variable} ${newsreader.variable} ${jetbrainsMono.variable}`}
      suppressHydrationWarning
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body className="font-sans antialiased bg-[var(--bg)] text-[var(--ink)] selection:bg-[var(--accent-soft)] selection:text-[var(--ink)]">
        <PwaRegistrar />
        <ThemedClerkProvider>{children}</ThemedClerkProvider>
      </body>
    </html>
  );
}
