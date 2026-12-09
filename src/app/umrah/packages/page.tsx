import { notFound } from 'next/navigation';
import { getPageBySlug } from "@/actions/pageActions";
import UmrahPackagesPageClient from "./UmrahPackagesPageClient";
import { buildPageMetadata } from "@/lib/seoMetadata";
import { loadCmsSectionContext } from "@/lib/cmsSectionContext";
import type { Metadata } from "next";

export async function generateMetadata(): Promise<Metadata> {
  const pageData = await getPageBySlug("/umrah-packages").catch(() => null);
  if (pageData?.status === 'draft') notFound();
  return buildPageMetadata(pageData || { title: "Umrah Packages" }, "/umrah-packages");
}

export default async function UmrahPackagesPage() {
  const pageData = await getPageBySlug("/umrah-packages").catch(() => null);
  if (pageData?.status === 'draft') notFound();
  const sections = (() => {
    if (!pageData?.sections) return [];
    if (Array.isArray(pageData.sections)) return pageData.sections;
    try {
      const parsed = JSON.parse(String(pageData.sections));
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  })();
  const sectionContext = await loadCmsSectionContext(sections);

  return <UmrahPackagesPageClient initialPageData={pageData} sectionContext={sectionContext} />;
}
