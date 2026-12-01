import type { Metadata, Viewport } from "next";
import { Nunito } from "next/font/google";
import "./globals.css";

// Nunito: a soft, rounded sans that matches the cute hillside world without
// looking heavy or "digital".
const nunito = Nunito({ subsets: ["latin"], display: "swap", variable: "--font-sans" });

const siteUrl =
  process.env.NEXT_PUBLIC_SITE_URL ??
  (process.env.VERCEL_PROJECT_PRODUCTION_URL
    ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
    : process.env.VERCEL_URL
      ? `https://${process.env.VERCEL_URL}`
      : "http://localhost:3000");

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: "TrivTrek",
  description: "An endless trivia adventure with the transforming Trekker.",
  manifest: "/manifest.webmanifest",
  appleWebApp: {
    capable: true,
    title: "TrivTrek",
    statusBarStyle: "default",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  viewportFit: "cover",
  // Keep the landscape at layout size and expose the area above the keyboard
  // through visualViewport so the feed can keep both the question and input in view.
  interactiveWidget: "resizes-visual",
  themeColor: "#8fc9ef",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={nunito.variable}>
      <body>{children}</body>
    </html>
  );
}
