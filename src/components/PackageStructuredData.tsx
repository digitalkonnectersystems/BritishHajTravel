import { buildPackageSchema } from '@/lib/jsonLd';
import { parseSeoSettings, toAbsoluteUrl } from '@/lib/seoMetadata';
import { getCurrencyConfiguration } from '@/lib/currencyService';
import { getSeoIntelligenceSettings } from '@/actions/pageActions';
import { resolveCanonicalPublicOrigin } from '@/lib/urlResolver';

export default async function PackageStructuredData({ pkg, slug }: { pkg: any; slug: string }) {
  const seo = parseSeoSettings(pkg.seoSettings);
  let custom: any;
  try { custom = typeof seo.jsonLdPayload === 'string' ? JSON.parse(seo.jsonLdPayload) : seo.jsonLdPayload; } catch { /* fallback */ }
  const [currency, settings] = await Promise.all([getCurrencyConfiguration(), getSeoIntelligenceSettings()]);
  const origin = resolveCanonicalPublicOrigin(settings);
  const url = toAbsoluteUrl(`/package/${slug}`, `/package/${slug}`, origin);
  const image = pkg.featuredImage ? toAbsoluteUrl(pkg.featuredImage, '', origin) : undefined;
  const jsonLd = buildPackageSchema(pkg, currency.code, url, custom, image);
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, '\\u003c') }} />;
}
