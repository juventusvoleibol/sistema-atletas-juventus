import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  cacheComponents: true,
  poweredByHeader: false, // não anunciar a tecnologia usada
  partialPrefetching: true,
  // o gerador de PDF roda só no servidor, com as fontes e o escudo de src/lib/pdf/recursos
  serverExternalPackages: ["@react-pdf/renderer"],
  outputFileTracingIncludes: { "/listas/pdf": ["./src/lib/pdf/recursos/**"] },
  experimental: {
    // planilhas dos formulários (~800 linhas) vão e voltam entre os passos da importação
    serverActions: { bodySizeLimit: "8mb" },
  },
  // Cabeçalhos de segurança em todas as páginas (dados pessoais de menores)
  async headers() {
    return [{
      source: "/:path*",
      headers: [
        { key: "X-Frame-Options", value: "DENY" }, // não pode ser aberto dentro de outro site
        { key: "Content-Security-Policy", value: "frame-ancestors 'none'; base-uri 'self'; form-action 'self'; object-src 'none'" },
        { key: "X-Content-Type-Options", value: "nosniff" },
        { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=(), usb=()" },
        { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
        { key: "X-Robots-Tag", value: "noindex, nofollow, noarchive" }, // buscadores não indexam
      ],
    }];
  },
};

export default nextConfig;
