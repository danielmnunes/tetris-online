import type { NextConfig } from "next";

// Set only by `pnpm build:pages`; the default vinext build is unaffected.
const isPagesBuild = process.env.GITHUB_PAGES === "true";

const nextConfig: NextConfig = isPagesBuild
  ? {
      output: "export",
      // Project pages live under /<repo>. CI passes the real value, which is
      // empty when a custom domain is configured.
      basePath: process.env.NEXT_PUBLIC_BASE_PATH,
    }
  : {};

export default nextConfig;
