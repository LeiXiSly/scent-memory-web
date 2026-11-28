import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Nostalgia Experience · Memory in Point Clouds",
  description: "Turn a personal memory and its scent into an explorable, multi-colour point-cloud world.",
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
