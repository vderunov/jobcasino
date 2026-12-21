import { Analytics } from "@vercel/analytics/next";
import type { Metadata } from "next";
import { DM_Serif_Display, Inter, JetBrains_Mono } from "next/font/google";
import { locales } from "@/i18n/config.ts";
import { getDictionary, getLocale } from "@/i18n/dictionaries.ts";
import "../globals.css";

const display = DM_Serif_Display({
  weight: "400",
  style: ["normal", "italic"],
  subsets: ["latin", "latin-ext"],
  variable: "--font-dm-serif",
});
const body = Inter({
  subsets: ["latin", "cyrillic"],
  variable: "--font-inter",
});
// Only app screens (header badge, roulette numbers) use it: not preloaded on every page.
const mono = JetBrains_Mono({
  subsets: ["latin", "cyrillic"],
  variable: "--font-jetbrains",
  preload: false,
});

export function generateStaticParams() {
  return locales.map((locale) => ({ locale }));
}

export async function generateMetadata(): Promise<Metadata> {
  const { locale, t } = await getDictionary();
  return {
    // Social previews (LinkedIn, Telegram, Slack) need absolute URLs; the image itself is
    // opengraph-image.jpg next to this layout, a shot of the landing hero.
    metadataBase: new URL("https://jobcasino.dev"),
    title: t.meta.title,
    description: t.meta.description,
    openGraph: {
      type: "website",
      siteName: "Jobcasino",
      title: t.meta.title,
      description: t.meta.description,
      locale: locale === "uk" ? "uk_UA" : "en_US",
    },
    twitter: { card: "summary_large_image" },
    alternates: {
      languages: Object.fromEntries(locales.map((l) => [l, `/${l}`])),
    },
  };
}

export default async function RootLayout({
  children,
}: LayoutProps<"/[locale]">) {
  return (
    <html
      lang={await getLocale()}
      className={`${display.variable} ${body.variable} ${mono.variable}`}
    >
      <body>
        {children}
        {/* Vercel Web Analytics: page views, no cookies. In development it only logs to the console. */}
        <Analytics />
      </body>
    </html>
  );
}
