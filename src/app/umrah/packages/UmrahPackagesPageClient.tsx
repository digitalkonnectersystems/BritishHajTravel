"use client";

import PageBanner from "@/components/PageBanner";
import PageSectionsRenderer from "@/components/PageSectionsRenderer";

type CmsSectionContext = {
  initialPackageData?: any;
  initialDestinationData?: any[];
  initialBlogData?: any[];
  initialGuideData?: any[];
  initialHajjGuideGrids?: any[];
  initialHotelDirectory?: any[];
};

function parseSections(value: unknown): any[] {
  if (Array.isArray(value)) return value;
  if (typeof value !== "string" || !value.trim()) return [];
  try {
    const parsed = JSON.parse(value);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

/**
 * Render the ordered sections saved in site_pages.sections. Section-specific
 * behavior stays centralized in PageSectionsRenderer, so adding another
 * supported section in Admin does not require a change to this page component.
 */
export default function UmrahPackagesPageClient({
  initialPageData,
  sectionContext = {},
}: {
  initialPageData?: any;
  sectionContext?: CmsSectionContext;
}) {
  const pageData = initialPageData || null;
  const sections = parseSections(pageData?.sections);
  const bannerLogoSection = sections.find((section: any) =>
    section?.type === "Banner Logo"
    && section.hidden !== true
    && section.visible !== false
  );

  return (
    <main className="min-h-screen bg-white">
      <PageBanner
        title={pageData?.bannerTitle || pageData?.title || "Umrah Packages"}
        description={pageData?.bannerDescription || ""}
        bgImage={pageData?.bannerBgImage}
        position={pageData?.bannerPosition}
        size={pageData?.bannerSize}
        heroSettings={pageData?.seoSettings}
        logo={bannerLogoSection?.data}
      />

      {sections.length > 0 && (
        <PageSectionsRenderer
          sections={sections}
          pageData={pageData}
          {...sectionContext}
        />
      )}
    </main>
  );
}
