import type { Metadata } from "next";
import { Orbitron, Rajdhani, Noto_Sans_KR } from "next/font/google";

import "./globals.css";

const headingFont = Rajdhani({
  subsets: ["latin"],
  weight: ["500", "600", "700"],
  variable: "--font-heading"
});

const bodyFont = Noto_Sans_KR({
  subsets: ["latin"],
  weight: ["400", "500", "700"],
  variable: "--font-body"
});

const digitalFont = Orbitron({
  subsets: ["latin"],
  weight: ["500", "700"],
  variable: "--font-digital"
});

export const metadata: Metadata = {
  title: "FlowTodo",
  description: "High-quality smooth todo app inspired by Porsche-style visual language."
};

export default function RootLayout({
  children
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="ko">
      <body
        className={`${headingFont.variable} ${bodyFont.variable} ${digitalFont.variable} antialiased`}
      >
        {children}
      </body>
    </html>
  );
}
