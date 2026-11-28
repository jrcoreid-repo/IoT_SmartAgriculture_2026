import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "PRM Banguntapan Utara Smart Agriculture",
  description: "Sistem pemantauan lahan pertanian",
  icons: { icon: "/agri-fields.svg" }
};

export default function RootLayout({
  children
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="id" suppressHydrationWarning>
      <head>
        {/* iOS can rewrite dates, phone numbers and addresses into links before React hydrates. */}
        <meta name="format-detection" content="telephone=no, date=no, email=no, address=no" />
      </head>
      <body>{children}</body>
    </html>
  );
}
