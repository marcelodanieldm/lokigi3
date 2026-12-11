import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Lokigi3",
  description: "Monitoreá y mejorá las reseñas de Google de tu negocio.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="es">
      <body>{children}</body>
    </html>
  );
}
