import type { NextConfig } from "next";

const nextConfig: NextConfig = {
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
