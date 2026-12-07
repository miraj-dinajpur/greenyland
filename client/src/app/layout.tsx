import type { Metadata } from "next";
import { Fraunces, Plus_Jakarta_Sans } from "next/font/google";
import { Toaster } from "sonner";
import { BRAND_CONFIG } from "@greennest/shared";
import { CartDrawer } from "@/components/layout/CartDrawer";
import { Footer } from "@/components/layout/Footer";
import { Navbar } from "@/components/layout/Navbar";
import "./globals.css";

const jakarta = Plus_Jakarta_Sans({
  subsets: ["latin"],
  variable: "--font-jakarta",
  display: "swap",
});

const fraunces = Fraunces({
  subsets: ["latin"],
  variable: "--font-fraunces",
  display: "swap",
});

const appUrl = process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";

export const metadata: Metadata = {
  title: {
    default: `${BRAND_CONFIG.name} — Online Plant & Nursery Shop in Bangladesh`,
    template: `%s | ${BRAND_CONFIG.name}`,
  },
  description:
    "Buy healthy indoor plants, balcony flowers, grafted fruit trees, terracotta pots, and organic soil blends online across all 8 divisions of Bangladesh.",
  keywords: [
    "online plant shop bangladesh",
    "nursery bangladesh",
    "indoor plants dhaka",
    "buy plants online bd",
    "fruit trees bangladesh",
    "terracotta pots bd",
    "gardening supplies bangladesh",
    BRAND_CONFIG.name,
  ],
  metadataBase: new URL(appUrl),
  alternates: {
    canonical: "/",
  },
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      "max-image-preview": "large",
      "max-snippet": -1,
    },
  },
  openGraph: {
    type: "website",
    locale: "en_BD",
    url: appUrl,
    siteName: BRAND_CONFIG.name,
    title: `${BRAND_CONFIG.name} — Online Plant & Nursery Shop in Bangladesh`,
    description:
      "Healthy indoor plants, balcony blooms, grafted terrace saplings, clay pots & organic potting mixes delivered across Bangladesh.",
  },
  twitter: {
    card: "summary_large_image",
    title: `${BRAND_CONFIG.name} — Plant & Nursery Shop Bangladesh`,
    description: BRAND_CONFIG.tagline,
  },
  ...(process.env.NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION
    ? {
        verification: {
          google: process.env.NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION,
        },
      }
    : {}),
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const websiteJsonLd = {
    "@context": "https://schema.org",
    "@type": "WebSite",
    name: BRAND_CONFIG.name,
    url: appUrl,
    potentialAction: {
      "@type": "SearchAction",
      target: `${appUrl}/shop?search={search_term_string}`,
      "query-input": "required name=search_term_string",
    },
  };

  const organizationJsonLd = {
    "@context": "https://schema.org",
    "@type": "Store",
    name: BRAND_CONFIG.name,
    url: appUrl,
    areaServed: "BD",
    priceRange: "৳৳",
  };

  return (
    <html lang="en" className={`${jakarta.variable} ${fraunces.variable}`}>
      <body className="flex min-h-screen flex-col">
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(websiteJsonLd) }}
        />
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(organizationJsonLd) }}
        />
        <Navbar />
        <main className="flex-1">{children}</main>
        <Footer />
        <CartDrawer />
        <Toaster position="top-right" richColors closeButton />
      </body>
    </html>
  );
}
