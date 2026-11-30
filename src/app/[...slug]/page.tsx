import PackageStructuredData from '@/components/PackageStructuredData';
import { runtimeInfo, runtimeWarn, runtimeError, shouldTracePublicPath } from '@/lib/runtimeDiagnostics';
import { notFound } from "next/navigation";
import { recordNotFound } from "@/actions/redirectActions";
import type { Metadata } from "next";
import { getPageBySlug } from "@/actions/pageActions";
import PageBanner from "@/components/PageBanner";
import PageSectionsRenderer from "@/components/PageSectionsRenderer";
import AboutPageClient from '@/app/about/AboutPageClient';
import { loadCmsSectionContext } from '@/lib/cmsSectionContext';
import RelatedUmrahPackages from "@/components/seasonal/RelatedUmrahPackages";
import { getPackageBySlug, getPackagesByType } from "@/actions/packageActions";
import PackageDetailPageClient from "@/app/package/[slug]/PackageDetailPageClient";
import HajjPackagesPageClient from "@/app/hajj/packages/HajjPackagesPageClient";
import UmrahPackagesPageClient from "@/app/umrah/packages/UmrahPackagesPageClient";
import { isPackageCardVisible } from "@/lib/packageCardVisibility";
import SafeRichText from "@/components/SafeRichText";
import { buildAeoFaqJsonLd, buildGeoSchemaExtension, buildVideoObjectJsonLd } from "@/lib/jsonLd";
import { getBlogBySlug } from "@/actions/blogActions";
import BlogDetailPage from "@/components/BlogDetailPage";
import { buildBlogMetadata, buildPackageMetadata, buildPageMetadata, parseSeoSettings } from "@/lib/seoMetadata";


export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug?: string[] }>;
}): Promise<Metadata> {
  const { slug = [] } = await params;
  const slugPath = `/${slug.join('/')}`;
  const trace = shouldTracePublicPath(slugPath);
  const startedAt = Date.now();
  if (slugPath === '/about') return {};

  const page = await getPageBySlug(slugPath).catch((error) => {
    if (trace) runtimeError('metadata.lookup_failed', error, { path: slugPath, source: 'sitePages' });
    return null;
  });
  if (page && page.status !== 'draft') {
    if (trace) runtimeInfo('metadata.resolved', { path: slugPath, source: 'sitePages', status: page.status, elapsedMs: Date.now() - startedAt });
    return buildPageMetadata(page, slugPath);
  }

  if (slug.length === 1) {
    const blog = await getBlogBySlug(slug[0]).catch((error) => {
      if (trace) runtimeError('metadata.lookup_failed', error, { path: slugPath, source: 'blogPosts' });
      return null;
    });
    if (blog?.isPublished) {
      if (trace) runtimeInfo('metadata.resolved', {
        path: slugPath, source: 'blogPosts', published: true,
        canonicalOverridePresent: Boolean(parseSeoSettings(blog.seoSettings).canonicalUrl),
        elapsedMs: Date.now() - startedAt,
      });
      return buildBlogMetadata(blog, slug[0]);
    }

    const packageData = await getPackageBySlug(slug[0]).catch((error) => {
      if (trace) runtimeError('metadata.lookup_failed', error, { path: slugPath, source: 'packages' });
      return null;
    });
    if (packageData && packageData.status !== 'draft') {
      if (trace) runtimeInfo('metadata.resolved', { path: slugPath, source: 'packages', status: packageData.status, elapsedMs: Date.now() - startedAt });
      return buildPackageMetadata(packageData, slug[0]);
    }
  }

  if (trace) runtimeWarn('metadata.not_found', { path: slugPath, elapsedMs: Date.now() - startedAt });
  return {};
}

export default async function DynamicPage({
  params,
}: {
  params: Promise<{ slug?: string[] }>;
}) {
  const { slug = [] } = await params;
  const slugPath = `/${slug.join("/")}`;
  const trace = shouldTracePublicPath(slugPath);
  const startedAt = Date.now();
  if (slugPath === "/about") notFound();
  const showRelatedUmrahPackages = [
    "/ramadan-umrah-packages",
    "/october-umrah-packages",
    "/december-umrah-packages",
    "/umrah-guide",
  ].includes(slugPath);
  let page;
  try {
    page = await getPageBySlug(slugPath);
  } catch (error) {
    if (trace) runtimeError('page.lookup_failed', error, { path: slugPath, source: 'sitePages' });
    throw error;
  }
  if (trace) runtimeInfo('page.cms_lookup', { path: slugPath, found: Boolean(page), status: page?.status || 'missing', elapsedMs: Date.now() - startedAt });
  if (page?.status === 'draft') {
    if (trace) runtimeWarn('page.not_found', { path: slugPath, reason: 'draft' });
    notFound();
  }

  if (!page) {
    if (slug.length === 1) {
      // Root-level blog URL, e.g. /nusuk-hajj-2027
      const blog = await getBlogBySlug(slug[0]).catch((error) => {
        if (trace) runtimeError('page.lookup_failed', error, { path: slugPath, source: 'blogPosts' });
        return null;
      });
      if (blog?.isPublished) {
        if (trace) runtimeInfo('page.resolved', {
          path: slugPath, source: 'blogPosts', published: true,
          contentPresent: Boolean(blog.content), contentChars: typeof blog.content === 'string' ? blog.content.length : 0,
          elapsedMs: Date.now() - startedAt,
        });
        return <BlogDetailPage blog={blog} slug={slug[0]} />;
      }
      if (trace) runtimeWarn('page.blog_unavailable', { path: slugPath, found: Boolean(blog), published: Boolean(blog?.isPublished) });

      // Fallback: check if the slug matches a package
      const packageData = await getPackageBySlug(slug[0]).catch((error) => {
        if (trace) runtimeError('page.lookup_failed', error, { path: slugPath, source: 'packages' });
        return null;
      });
      if (packageData && packageData.status !== 'draft') {
        if (trace) runtimeInfo('page.resolved', { path: slugPath, source: 'packages', status: packageData.status, elapsedMs: Date.now() - startedAt });
        return (
          <>
            <PackageStructuredData pkg={packageData} slug={slug[0]} />
            <PackageDetailPageClient initialSlug={slug[0]} initialPackage={packageData} />
          </>
        );
      }
    }
    // Do not count an unpublished/draft page as an ordinary missing URL.
    if (trace) runtimeWarn('page.not_found', { path: slugPath, reason: 'not_in_cms_blog_packages_or_redirects', elapsedMs: Date.now() - startedAt });
    if (!page) await recordNotFound(slugPath);
    notFound();
  }

  let sections: any[] = [];
  if (page.sections) {
    try {
      sections =
        typeof page.sections === "string"
          ? JSON.parse(page.sections)
          : page.sections;
    } catch {
      sections = [];
    }
  }

  const sectionContext = await loadCmsSectionContext(sections);
  const isGalleryPage = sections.some((sec: any) => sec?.type === 'Gallery');
  const bannerLogoSection = sections.find((sec: any) =>
    sec?.type === 'Banner Logo' && sec.hidden !== true && sec.visible !== false
  );
  if (slugPath === '/about-umrah') {
    return <AboutPageClient initialPageData={page} sectionContext={sectionContext} />;
  }

  if (slugPath === '/hajj-packages') {
    const packages = await getPackagesByType('hajj').catch(() => []);
    const hajjPackages = packages.filter((p: any) => p.type === 'hajj' && p.status === 'available' && isPackageCardVisible(p));
    return <HajjPackagesPageClient initialPageData={page} packages={hajjPackages} />;
  }

  if (slugPath === '/umrah-packages') {
    const packages = await getPackagesByType('umrah').catch(() => []);
    const umrahPackages = packages.filter((p: any) => p.type === 'umrah' && p.status === 'available' && isPackageCardVisible(p));
    return <UmrahPackagesPageClient initialPageData={page} packages={umrahPackages} />;
  }

  const isFlightBooking = slug.join("/") === "airline-tickets-booking";

  const pageSeo = parseSeoSettings(page.seoData || page.seoSettings);
  let pageJsonLd = '';
  if (pageSeo.jsonLdPayload) {
    try {
      const raw = typeof pageSeo.jsonLdPayload === 'string'
        ? pageSeo.jsonLdPayload
        : JSON.stringify(pageSeo.jsonLdPayload);
      const withoutScriptWrapper = raw.trim().replace(/^<script\b[^>]*>/i, '').replace(/<\/script>\s*$/i, '').trim();
      const parsed = JSON.parse(withoutScriptWrapper);
      if (parsed && typeof parsed === 'object') {
        pageJsonLd = JSON.stringify(parsed).replace(/</g, '\\u003c');
      }
    } catch (error) {
      if (trace) runtimeError('page.jsonld_invalid', error, { path: slugPath });
      // Invalid JSON-LD must not render as a script or break the page.
    }
  }

  const pageCanonicalUrl = `https://www.britishhajtravel.com${slugPath === '/' ? '' : slugPath}`;
  const aeoFaqLd = Array.isArray(pageSeo.aeoFaqs) ? buildAeoFaqJsonLd(pageSeo.aeoFaqs) : null;
  const geoSchemaLd = buildGeoSchemaExtension({
    url: pageCanonicalUrl,
    title: String(pageSeo.metaTitle || page.title || ''),
    geoSummary: pageSeo.geoSummary,
    geoClusters: Array.isArray(pageSeo.geoClusters) ? pageSeo.geoClusters : [],
  });
  const sectionVideoLds = sections
    .filter((sec: any) => sec && sec.hidden !== true && sec.visible !== false && (sec.data?.videoUrl || sec.data?.youtubeUrl))
    .map((sec: any) => {
      const d = sec.data || {};
      const vUrl = String(d.videoUrl || d.youtubeUrl || '').trim();
      const isDirect = /\.(mp4|webm|ogg|mov|m4v)(\?.*)?$/i.test(vUrl);
      return buildVideoObjectJsonLd({
        name: String(d.badgeTitle || d.title || page.title || 'British Haj Travel Video').replace(/<[^>]+>/g, ' ').trim(),
        description: String(d.description || d.badgeSubtitle || page.bannerDescription || '').replace(/<[^>]+>/g, ' ').trim(),
        thumbnailUrl: d.videoPoster || d.image || page.bannerBgImage || undefined,
        contentUrl: isDirect ? vUrl : undefined,
        embedUrl: !isDirect ? vUrl : undefined,
        pageUrl: pageCanonicalUrl,
      });
    });

  if (trace) runtimeInfo('page.resolved', { path: slugPath, source: 'sitePages', sections: sections.length, elapsedMs: Date.now() - startedAt });
  return (
    <main className={`${isFlightBooking ? "bg-blue-lt" : "bg-white"} min-h-screen`}>
      {pageJsonLd && (
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: pageJsonLd }} />
      )}
      {aeoFaqLd && (
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(aeoFaqLd).replace(/</g, '\\u003c') }} />
      )}
      {geoSchemaLd && (
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(geoSchemaLd).replace(/</g, '\\u003c') }} />
      )}
      {sectionVideoLds.map((vLd, vIdx) => (
        <script key={`video-ld-${vIdx}`} type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(vLd).replace(/</g, '\\u003c') }} />
      ))}
      <PageBanner
        title={isGalleryPage ? page.title : (page.bannerTitle || page.title)}
        description={page.bannerDescription || ""}
        bgImage={page.bannerBgImage || undefined}
        position={page.bannerPosition || undefined}
        size={page.bannerSize || undefined}
        heroSettings={page.seoSettings}
        heroAlt={pageSeo.heroAlt || undefined}
        logo={bannerLogoSection?.data}
      />

      {sections.length > 0 ? (
        <div className="w-full mx-auto">
          <PageSectionsRenderer
            sections={sections}
            pageData={page}
            {...sectionContext}
          />
        </div>
      ) : page.richText ? (
        <div className="w-full max-w-4xl mx-auto px-4 py-12 prose max-w-none">
          <SafeRichText html={String(page.richText)} downgradeH1 />
        </div>
      ) : (
        <div className="w-full max-w-4xl mx-auto px-4 py-16 text-center">
          <h2 className="text-xl font-bold text-slate-700">{page.title}</h2>
          <p className="text-green mt-2">Content coming soon.</p>
        </div>
      )}
      {showRelatedUmrahPackages && <RelatedUmrahPackages currentPath={slugPath} />}
    </main>
  );
}
