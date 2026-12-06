import "../language-tokens.css";
import "../studio-craft.css";
import "../public-pages.css";
import "../public-responsive.css";
import "../public-language.css";
import "../public-editorial.css";
import "./rush.css";
import "./motion.css";
import type { Metadata } from "next";
import { ViewTransition } from "react";
import { PUBLIC_ROBOTS } from "@/lib/seo";
import SiteHeader from "@/components/site-header";
import SiteFooter from "@/components/site-footer";
import LinkSourceTracker from "@/components/link-source-tracker";
import RushBannerSlot from "@/components/rush/rush-banner-slot";
import PageMotion, { MOTION_BOOT } from "@/components/rush/page-motion";
import { display } from "../fonts/display";

export const metadata: Metadata = { robots: PUBLIC_ROBOTS };
// The rush banner reads the published cycle, so every public page refreshes it at most a minute late.
export const revalidate = 60;

export default function MarketingLayout({ children }: { children: React.ReactNode }) {
  return (
    <div data-marketing className={`${display.variable} flex flex-1 flex-col`}>
      {/* Sets html.mx before first paint when motion is allowed (see page-motion.tsx). */}
      <script dangerouslySetInnerHTML={{ __html: MOTION_BOOT }} />
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[100] focus:rounded-md focus:bg-white focus:px-4 focus:py-2 focus:font-semibold focus:text-mecg-navy focus-visible:outline-2 focus-visible:outline-offset-3 focus-visible:outline-mecg-navy"
      >
        Skip to main content
      </a>
      <SiteHeader />
      {/* Moving between public pages crossfades the content; the header and footer stay put. */}
      <ViewTransition>{children}</ViewTransition>
      <SiteFooter />
      <RushBannerSlot />
      <LinkSourceTracker />
      <PageMotion />
    </div>
  );
}
