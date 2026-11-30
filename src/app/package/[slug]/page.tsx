import type { Metadata } from 'next';
import { resolveMissingRouteOrNotFound } from '@/lib/routeFallback';
import { getPackageDetailsAction } from '@/actions/pageActions';
import { getPackageBySlug } from '@/actions/packageActions';
import PackageDetailPageClient from './PackageDetailPageClient';
import { buildPackageMetadata } from '@/lib/seoMetadata';
import PackageStructuredData from '@/components/PackageStructuredData';

async function loadPackage(slug: string) {
  let pkg = await getPackageBySlug(slug).catch(() => null);
  if (!pkg) pkg = await getPackageDetailsAction(slug).catch(() => null);
  return pkg;
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const pkg = await loadPackage(slug);
  if (!pkg) return {};
  return buildPackageMetadata(pkg, slug);
}

export default async function StandalonePackageDetailPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const initialPackage = await loadPackage(slug);
  if (!initialPackage) await resolveMissingRouteOrNotFound(`/package/${slug}`);

  return (
    <>
      <PackageStructuredData pkg={initialPackage} slug={slug} />
      <PackageDetailPageClient initialSlug={slug} initialPackage={initialPackage} />
    </>
  );
}
