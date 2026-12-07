import type { Metadata } from "next";
import type { ReactNode } from "react";
import { Analytics } from "@vercel/analytics/next";
import { SpeedInsights } from "@vercel/speed-insights/next";
import SiteInsightsTracker from "@/components/site-insights-tracker";
import { ROOT_METADATA, ORGANIZATION_JSON_LD } from "@/lib/seo";
import { serializeJsonLd } from "@/lib/json-ld";
import "./globals.css";
import "./studio.css";
import "./identity.css";
import { body, display } from "./fonts/display";

export const metadata: Metadata = ROOT_METADATA;

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html
      lang="en"
      data-scroll-behavior="smooth"
      className="h-full scroll-smooth antialiased"
    >
      <body className={`${body.variable} ${display.variable} min-h-full flex flex-col`}>
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: serializeJsonLd(ORGANIZATION_JSON_LD) }} />
        {children}
        <Analytics />
        <SpeedInsights />
        <SiteInsightsTracker />
      </body>
    </html>
  );
}
