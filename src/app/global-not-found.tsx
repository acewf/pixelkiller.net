import type { Metadata } from "next";
import { NotFoundView } from "@/components/NotFoundView";
import { site } from "@/content/site";
import { defaultTheme } from "@/theme/themes";
import { fontClassNames } from "./fonts";
import "./globals.css";

export const metadata: Metadata = { title: site.notFound.title };

// Unmatched URLs (/does-not-exist is rewritten to /<tier>/does-not-exist, which
// matches no route) never reach [tier]/layout.tsx, so [tier]/not-found.tsx cannot
// render them. global-not-found.tsx is the documented answer when the root layout
// sits under a dynamic segment and bypasses layouts, so it supplies its own
// <html> and imports the styles itself. Docs:
// node_modules/next/dist/docs/app/api-reference/file-conventions/not-found.md
// A 404 carries no per-tier enhancement, so it is marked as the css tier.
export default function GlobalNotFound() {
  return (
    <html lang="en-GB" data-tier="css" data-theme={defaultTheme} className={fontClassNames}>
      <body className="bg-ground font-sans text-ink antialiased">
        <NotFoundView />
      </body>
    </html>
  );
}
