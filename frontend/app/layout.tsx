import type { Metadata, Viewport } from "next";

import "leaflet/dist/leaflet.css";
import "./globals.css";

import { Providers } from "@/app/providers";

export const metadata: Metadata = {
  title: {
    default: "SafeStreets AI — Karachi Safety Command Center",
    template: "%s · SafeStreets AI",
  },
  description:
    "Report. Alert. Protect. Build Safer Streets. AI-powered street safety reporting and incident response platform — Karachi pilot.",
};

export const viewport: Viewport = {
  themeColor: "#0b1120",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body className="min-h-screen antialiased">
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
