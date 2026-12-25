import type { Metadata, Viewport } from "next";
import "./globals.css";

// Next does not prefix metadata icon URLs with basePath.
const favicon = `${process.env.NEXT_PUBLIC_BASE_PATH ?? ""}/favicon.svg`;

export const metadata: Metadata = {
  title: "Tetris",
  description: "Jogue Tetris no celular ou no computador.",
  icons: {
    icon: favicon,
    shortcut: favicon,
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  viewportFit: "cover",
  themeColor: "#060816",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="pt-BR">
      <body>{children}</body>
    </html>
  );
}
