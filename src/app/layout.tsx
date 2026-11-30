import type { Metadata, Viewport } from "next";
import { Plus_Jakarta_Sans, Space_Grotesk } from "next/font/google";
import "./globals.css";

const jakarta = Plus_Jakarta_Sans({ subsets: ["latin", "latin-ext"], variable: "--font-jakarta", display: "swap" });
const grotesk = Space_Grotesk({ subsets: ["latin", "latin-ext"], weight: ["500", "600", "700"], variable: "--font-grotesk", display: "swap" });
import { BottomNav } from "@/components/BottomNav";
import { Suspense } from "react";
import { NavTracker } from "@/components/NavHistory";
import { NavProgress } from "@/components/NavProgress";
import { AppMenuShell } from "@/components/AppMenu";
import { NotificationDismisser } from "@/components/NotificationDismisser";
import { FeedbackButton } from "@/components/FeedbackButton";

// Paylaşım önizlemesi (Open Graph) görselinin tam adresi için; Vercel'de canlı alan adı
const SITE_URL = process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : "http://localhost:3000";
const DESCRIPTION = "Maç sonrası puanlama, FIFA tarzı rating ve dengeli takım kurma";

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: "Halısaha Performans",
  description: DESCRIPTION,
  appleWebApp: { capable: true, title: "Halısaha", statusBarStyle: "black-translucent" },
  // Görsel: app/opengraph-image.tsx (alt sayfalar devralır)
  openGraph: { type: "website", siteName: "Halısaha", locale: "tr_TR", title: "Halısaha Performans", description: DESCRIPTION },
  twitter: { card: "summary_large_image" },
};

export const viewport: Viewport = {
  themeColor: "#051424",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="tr" className={`${jakarta.variable} ${grotesk.variable}`}>
      <head>
        {/* Tasarımdaki ikon seti (Material Symbols Outlined) */}
        {/* eslint-disable-next-line @next/next/no-page-custom-font */}
        <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Material+Symbols+Outlined:opsz,wght,FILL,GRAD@20..48,400,0..1,0&display=block" />
      </head>
      <body className="antialiased">
        <AppMenuShell>
          <div className="mx-auto w-full max-w-lg px-4 pb-28">{children}</div>
          <Suspense fallback={null}>
            <NavTracker />
            <NavProgress />
          </Suspense>
          <BottomNav />
          <FeedbackButton />
          <NotificationDismisser />
        </AppMenuShell>
      </body>
    </html>
  );
}
