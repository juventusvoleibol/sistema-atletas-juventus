import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
  experimental: {
    // planilhas dos formulários (~800 linhas) vão e voltam entre os passos da importação
    serverActions: { bodySizeLimit: "8mb" },
  },
};

export default nextConfig;
