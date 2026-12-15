import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // The git SHA of the build (set by the deploy script). Guards against version skew
  // between a page already open in a browser and a newly restarted server. Docs:
  // node_modules/next/dist/docs/app/api-reference/config/next-config-js/deploymentId.md
  deploymentId: process.env.DEPLOYMENT_ID,
  // nginx compresses (gzip and brotli, deploy/nginx.conf.example); Next compressing too would
  // double the work and hide brotli. Docs: node_modules/next/dist/docs/app/api-reference/config/next-config-js/compress.md
  compress: false,
  experimental: {
    // Needed because the root layout sits under [tier]: unmatched URLs bypass it.
    // See src/app/global-not-found.tsx.
    globalNotFound: true,
    // The stylesheet arrives in the document's <style>, not a render-blocking <link> fetched after it: a first visit
    // paints a round trip sooner (Lighthouse mobile FCP 1205 -> ~960 ms), for ~30 KB more brotli on every document.
    // Client navigations to prerendered pages still use <link>. Docs:
    // node_modules/next/dist/docs/app/api-reference/config/next-config-js/inlineCss.md
    inlineCss: true,
  },
  // Next's client entry (next/dist/esm/client/app-globals.js) imports this module for every page: shims for browsers
  // older than Next's own supported floor (Chrome 111, Safari 16.4), all native there but URL.canParse, which
  // Lighthouse flags as legacy JavaScript. Turbopack matches the import's literal request, so src/lib/polyfills.ts (the
  // canParse shim alone) loads in its place. src/lib/polyfills.test.ts fails if a Next upgrade changes the import.
  turbopack: {
    resolveAlias: { "../build/polyfills/polyfill-module": "./src/lib/polyfills.ts" },
  },
  // The old portfolio lived at /projects. That history is now the Work section,
  // so inbound links land there instead of on a 404.
  async redirects() {
    return [{ source: "/projects", destination: "/#work", permanent: true }];
  },
};

export default nextConfig;
