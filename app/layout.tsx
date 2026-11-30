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
  // The on-screen keyboard overlays the page instead of resizing it, so nothing
  // jumps when you start typing (the answer box already sits in the top half).
  interactiveWidget: "overlays-content",
  themeColor: "#8fc9ef",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={nunito.variable}>
      <body>{children}</body>
    </html>
  );
}
