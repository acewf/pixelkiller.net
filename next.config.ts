import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // The git SHA of the build (set by the deploy script). Guards against version skew
  // between a page already open in a browser and a newly restarted server. Docs:
  // node_modules/next/dist/docs/app/api-reference/config/next-config-js/deploymentId.md
  deploymentId: process.env.DEPLOYMENT_ID,
  // nginx compresses (gzip and brotli, deploy/nginx.conf.example); Next compressing too would
  // double the work and hide brotli. Docs: node_modules/next/dist/docs/app/api-reference/config/next-config-js/compress.md
  compress: false,
  // Needed because the root layout sits under [tier]: unmatched URLs bypass it.
  // See src/app/global-not-found.tsx.
  experimental: { globalNotFound: true },
  // The old portfolio lived at /projects. That history is now the Work section,
  // so inbound links land there instead of on a 404.
  async redirects() {
    return [{ source: "/projects", destination: "/#work", permanent: true }];
  },
};

export default nextConfig;
