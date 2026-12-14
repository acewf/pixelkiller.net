import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { TIERS, type Tier } from "@/lib/tier";
import { tier } from "next/root-params";
import { Analytics } from "@/components/Analytics";
import { Chrome } from "@/components/chrome/Chrome";
import { TransitionHost } from "@/components/nav/TransitionHost";
import { TierEnhancer } from "@/components/tier/TierEnhancer";
import { INTRO_BOOT } from "@/components/scene/introSession";
import { SCROLL_BOOT } from "@/components/nav/scrollBoot";
import { baseOpenGraph } from "@/content/seo";
import { site } from "@/content/site";
import { defaultTheme, themes } from "@/theme/themes";
import { fontClassNames } from "../fonts";
import "../globals.css";

export const metadata: Metadata = {
  metadataBase: new URL(site.url),
  title: site.title,
  description: site.description,
  openGraph: baseOpenGraph,
};

export const viewport: Viewport = {
  themeColor: themes[defaultTheme].swatch.ground,
  colorScheme: themes[defaultTheme].colorScheme,
};

// One static build per tier. Docs: node_modules/next/dist/docs/app/api-reference/functions/generate-static-params.md
export const generateStaticParams = () => TIERS.map((tier) => ({ tier }));

// `dynamic = 'error'` fails the build if any page under [tier] reads cookies(),
// headers() or other request-time data (spec criterion 12). Docs:
// node_modules/next/dist/docs/app/guides/caching-without-cache-components.md
export const dynamic = "error";

// Only the three tiers exist; anything else is a 404. Docs:
// node_modules/next/dist/docs/app/api-reference/file-conventions/route-segment-config/dynamicParams.md
export const dynamicParams = false;

// `tier` is a root param (the dynamic segment above the root layout), so it is
// readable here and in any Server Component without prop drilling. Docs:
// node_modules/next/dist/docs/app/api-reference/functions/next-root-params.md
export default async function RootLayout({ children }: Readonly<{ children: ReactNode }>) {
  const current = await tier();
  return (
    <html lang="en-GB" data-scroll-behavior="smooth" data-tier={current} data-theme={defaultTheme} className={fontClassNames} suppressHydrationWarning>
      <body className="bg-ground font-sans text-ink antialiased">
        {/* Decides before the first paint whether the intro plays (sets <html data-intro>): once per session, never under reduced motion. */}
        <script dangerouslySetInnerHTML={{ __html: INTRO_BOOT }} />
        {/* Turns smooth scrolling on only after the first landing, so a hash on load jumps (sets <html data-landed>). */}
        <script dangerouslySetInnerHTML={{ __html: SCROLL_BOOT }} />
        {children}
        <Chrome />
        <TransitionHost />
        <TierEnhancer tier={current as Tier} />
        <Analytics domain={new URL(site.url).hostname} tier={current as Tier} />
      </body>
    </html>
  );
}
