import type { Metadata, Viewport } from "next";
import { Analytics } from "@/components/Analytics";
import { Chrome } from "@/components/chrome/Chrome";
import { NotFoundView } from "@/components/NotFoundView";
import { SCROLL_BOOT } from "@/components/nav/scrollBoot";
import { site } from "@/content/site";
import { defaultTheme, themes } from "@/theme/themes";
import { fontClassNames } from "./fonts";
import "./globals.css";

export const metadata: Metadata = { title: site.notFound.title };

// Unmatched URLs (/does-not-exist is rewritten to /<tier>/does-not-exist, which
// matches no route) never reach [tier]/layout.tsx, so [tier]/not-found.tsx cannot
// render them. global-not-found.tsx is the documented answer when the root layout
// sits under a dynamic segment and bypasses layouts, so it supplies its own
// <html> and imports the styles itself. Docs:
// node_modules/next/dist/docs/app/api-reference/file-conventions/not-found.md
// A 404 carries no per-tier enhancement, so it is always the css tier, even when
// Server-Timing names another tier (the proxy chose one before the miss).
export const viewport: Viewport = {
  themeColor: themes[defaultTheme].swatch.ground,
  colorScheme: themes[defaultTheme].colorScheme,
};

export default function GlobalNotFound() {
  return (
    <html lang="en-GB" data-scroll-behavior="smooth" data-tier="css" data-theme={defaultTheme} className={fontClassNames} suppressHydrationWarning>
      <body className="bg-ground font-sans text-ink antialiased">
        <script dangerouslySetInnerHTML={{ __html: SCROLL_BOOT }} />
        <NotFoundView />
        <Chrome />
        <Analytics domain={new URL(site.url).hostname} tier="css" />
      </body>
    </html>
  );
}
