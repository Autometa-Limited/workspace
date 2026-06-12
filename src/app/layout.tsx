import type { Metadata } from "next";
import "./globals.css";
import "./blocknote-notion.css";
import { Providers } from "./providers";

export const metadata: Metadata = {
  title: "Workspace",
  description: "Multi-tenant Notion-style workspace — docs, databases, block editor.",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body className="antialiased">
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
