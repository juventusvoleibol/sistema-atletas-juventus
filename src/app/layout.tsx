import type { Metadata } from "next";
import "@fontsource/barlow/400.css";
import "@fontsource/barlow/500.css";
import "@fontsource/barlow/600.css";
import "@fontsource/barlow-condensed/600.css";
import "./globals.css";

export const metadata: Metadata = {
  title: "Juventus Vôlei",
  description: "Sistema da escolinha de vôlei da Juventus",
  robots: { index: false, follow: false },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="pt-BR">
      <body>
        {children}
        <p className="credito" aria-hidden="true">Desenvolvido por Yuri D. Tiggemann</p>
      </body>
    </html>
  );
}
