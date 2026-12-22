import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
  // o gerador de PDF roda só no servidor, com as fontes e o escudo de src/lib/pdf/recursos
  serverExternalPackages: ["@react-pdf/renderer"],
  outputFileTracingIncludes: { "/listas/pdf": ["./src/lib/pdf/recursos/**"] },
  experimental: {
    // planilhas dos formulários (~800 linhas) vão e voltam entre os passos da importação
    serverActions: { bodySizeLimit: "8mb" },
  },
};

export default nextConfig;
