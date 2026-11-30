import { MediaAltProvider } from '@/components/MediaImage';
import { getPublicMediaAlt } from '@/lib/mediaAltServer';
import type { Metadata } from "next";
import { headers } from "next/headers";
import { Marcellus, Plus_Jakarta_Sans, Poppins } from "next/font/google";
import Header from "@/components/Header";
import Footer from "@/components/Footer";
import WhatsAppFloat from "@/components/WhatsAppFloat";
import FloatingShareBar from "@/components/FloatingShareBar";
import RevealOnScroll from "@/components/RevealOnScroll";
import FrontendMaintenanceWrapper from "@/components/FrontendMaintenanceWrapper";
import DisclaimerPopupModal from "@/components/DisclaimerPopupModal";
import FontAwesomeStylesheet from "@/components/FontAwesomeStylesheet";
import Script from "next/script";
import {
  getSiteIdentity,
  getLoginAuthSettings,
  getNavItems,
  getGalleryNavItems,
  getFooterData,
  getSeoIntelligenceSettings,
  getGlobalCss,
} from "@/actions/pageActions";
import { resolveCanonicalPublicOrigin, getSiteEnvironment, isProductionSiteHost, resolveRequestHost } from '@/lib/urlResolver';
import { getHiddenSitePagePaths } from "@/lib/sitePageVisibility";
import { db } from "@/db";
import { visaProcessing } from "@/db/schema";
import { isHiddenInternalLink, removeHiddenNavigation } from "@/lib/publicPageVisibility";
import "./globals.css";
import { getCurrencyConfiguration } from "@/lib/currencyService";
import { CurrencyProvider } from "@/components/CurrencyProvider";
import { SITE_FAVICON_PATH } from "@/lib/siteFavicon";
import { runtimeInfo } from '@/lib/runtimeDiagnostics';

// The CMS navigation JSON is dynamically loaded; give it an explicit shape
// before passing it to the generic visibility filter.
type NavigationItem = {
  id: string;
  label: string;
  url: string;
  level: number;
  children: NavigationItem[];
};

const marcellus = Marcellus({
  subsets: ["latin"],
  weight: "400",
  variable: "--font-marcellus",
  display: "swap",
});

const plusJakartaSans = Plus_Jakarta_Sans({
  subsets: ["latin"],
  weight: "variable",
  variable: "--font-plus-jakarta-sans",
  display: "swap",
});

const poppins = Poppins({
  subsets: ["latin"],
  weight: ["100", "200", "300", "400", "500", "600", "700", "800", "900"],
  variable: "--font-poppins",
  display: "swap",
  preload: false,
});

export async function generateMetadata(): Promise<Metadata> {
  const [identity, seoSettings] = await Promise.all([
    getSiteIdentity(),
    getSeoIntelligenceSettings(),
  ]);
  // SEO settings may be shared by the live and staging deployments. The actual
  // request host must be production before metadata can become indexable.
  const requestHost = resolveRequestHost(await headers());
  const isIndexingEnabled = isProductionSiteHost(requestHost) && getSiteEnvironment(seoSettings) === 'production' && (seoSettings?.siteIndexingEnabled ?? true);
  runtimeInfo('metadata.root', {
    requestHost, siteEnvironment: seoSettings?.siteEnvironment,
    siteIndexingEnabled: seoSettings?.siteIndexingEnabled,
    isProductionHost: isProductionSiteHost(requestHost),
    isIndexingEnabled, metadataBase: resolveCanonicalPublicOrigin(seoSettings),
  });

  return {
    metadataBase: new URL(resolveCanonicalPublicOrigin(seoSettings)),
    title: identity?.siteName || "British Haj Travel UK",
    description: identity?.tagline || "",
    icons: {
      icon: { url: SITE_FAVICON_PATH, type: "image/png", sizes: "1254x1254" },
      shortcut: SITE_FAVICON_PATH,
      apple: { url: SITE_FAVICON_PATH, type: "image/png", sizes: "1254x1254" },
    },
    robots: !isIndexingEnabled ? { index: false, follow: false } : undefined,
    verification: seoSettings?.googleSearchConsoleCode ? {
      google: seoSettings.googleSearchConsoleCode,
    } : undefined,
  };
}

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const [identity, loginAuth, navItems, galleryNavItems, footerData, seoSettings, currencySettings, globalCss, mediaAlt] = await Promise.all([
    getSiteIdentity(),
    getLoginAuthSettings(),
    getNavItems(),
    getGalleryNavItems(),
    getFooterData(),
    getSeoIntelligenceSettings(),
    getCurrencyConfiguration(),
    getGlobalCss(),
    getPublicMediaAlt(),
  ]);
  const [unpublishedSitePaths, visaRecords] = await Promise.all([
    getHiddenSitePagePaths(),
    db.select({ slug: visaProcessing.slug, status: visaProcessing.status }).from(visaProcessing)
      .catch(error => { console.error('[navigation] Visa visibility query failed', error); return [] as { slug: string; status: 'draft' | 'published' }[]; }),
  ]);
  const unpublishedVisaPaths = visaRecords.filter(page => page.status !== 'published').map(page => page.slug);
  const publishedVisaPaths = visaRecords.filter(page => page.status === 'published').map(page => page.slug);
  const hiddenPaths = [...unpublishedSitePaths, ...unpublishedVisaPaths];
  // Keep configured links, but never link visitors to unpublished or missing visa CMS pages.
  const navWithDestinations = removeHiddenNavigation(navItems as NavigationItem[], hiddenPaths, publishedVisaPaths);
  // Navigation submenu links are managed in Admin > Navigation Menus.
  // Do not inject hotel-directory categories here: they duplicate the
  // manually configured Makkah/Madina hotel links in nav_items.
  const liveNavItems = navWithDestinations;
  const existingGalleryItem = liveNavItems.find((item: any) => item.id === 'galleries' || item.label?.toLowerCase() === 'gallery');
  if (galleryNavItems.length > 0 && !hiddenPaths.includes('/gallery')) {
    if (existingGalleryItem) {
      existingGalleryItem.url = '/gallery';
      existingGalleryItem.children = galleryNavItems;
    } else {
      liveNavItems.push({ id: 'galleries', label: 'Gallery', url: '/gallery', level: 1, children: galleryNavItems });
    }
  }
  const visibleFooterData = {
    ...footerData,
    servicesLinks: (footerData?.servicesLinks || []).filter((item: any) => !isHiddenInternalLink(item.url, hiddenPaths, publishedVisaPaths)),
    sitemapLinks: (footerData?.sitemapLinks || []).filter((item: any) => !isHiddenInternalLink(item.url, hiddenPaths, publishedVisaPaths)),
  };
  const initialMaintenanceMode = loginAuth?.maintenanceMode ?? false;
  const initialMaintenanceScope = loginAuth?.maintenanceScope === 'selected_pages' ? 'selected_pages' : 'entire_site';
  const initialMaintenancePaths = Array.isArray(loginAuth?.maintenancePaths) ? loginAuth.maintenancePaths : [];

  const gaId = (seoSettings?.googleAnalyticsId || "").trim();
  const isValidGaId = /^(G|GT|AW|DC)-[A-Z0-9-]+$/i.test(gaId);
  const isGaActive = (seoSettings?.googleAnalyticsEnabled ?? true) && isValidGaId;
  const safeGlobalCss = typeof globalCss === "string"
    ? globalCss.replace(/<\s*\/?\s*style\b[^>]*>/gi, "")
    : "";

  return (
    <html
      lang="en"
      data-scroll-behavior="smooth"
      className={`${marcellus.variable} ${plusJakartaSans.variable} ${poppins.variable}`}
    >
      <head>
        <FontAwesomeStylesheet />
        <link rel="alternate" type="application/rss+xml" title="British Haj Travel RSS Feed" href="/feed/" />
        {safeGlobalCss.trim() ? (
          <style id="bht-global-css" dangerouslySetInnerHTML={{ __html: safeGlobalCss }} />
        ) : null}
        {/* Google Analytics 4 (GA4) Tracking Script */}
        {isGaActive && (
          <>
            <Script
              src={`https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(gaId)}`}
              strategy="afterInteractive"
            />
            <Script id="google-analytics" strategy="afterInteractive">
              {`
                window.dataLayer = window.dataLayer || [];
                function gtag(){dataLayer.push(arguments);}
                gtag('js', new Date());
                // Same-origin Media Library previews must not inflate GA4 pageviews.
                if (!new URLSearchParams(window.location.search).has('__bht_media_scan')) {
                  gtag('config', ${JSON.stringify(gaId)}, {
                    page_path: window.location.pathname,
                  });
                }
              `}
            </Script>
          </>
        )}
      </head>

      <body suppressHydrationWarning>
        <MediaAltProvider metadata={mediaAlt}>
        <CurrencyProvider initial={currencySettings}>
          <FrontendMaintenanceWrapper initialMaintenanceMode={initialMaintenanceMode} initialMaintenanceScope={initialMaintenanceScope} initialMaintenancePaths={initialMaintenancePaths}>
            <Header initialNavItems={liveNavItems} initialIdentity={identity} />
            {children}
            <Footer initialFooterData={visibleFooterData} />
            <WhatsAppFloat initialIdentity={identity} />
            <FloatingShareBar />
            <RevealOnScroll />
            <DisclaimerPopupModal />
          </FrontendMaintenanceWrapper>
        </CurrencyProvider>
        </MediaAltProvider>
      </body>
    </html>
  );
}
