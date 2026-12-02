import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Clearpoint — Accessibility workspace",
  description: "Find accessibility barriers. Inspect page source, review WCAG 2.2 criteria, and build an evidence-based report.",
  icons: {
    icon: "/favicon.svg",
    shortcut: "/favicon.svg",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="antialiased">{children}</body>
    </html>
  );
}
