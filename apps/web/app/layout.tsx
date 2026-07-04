import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Tech Event Royale — OpenUI",
  description:
    "connpass IT イベント参加者数バトル + Generative UI（OpenUI 版・第6段 POC）",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="ja"
      className="h-full antialiased"
      suppressHydrationWarning
    >
      <body className="min-h-full">{children}</body>
    </html>
  );
}
