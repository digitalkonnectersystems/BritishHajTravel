import type { Metadata } from 'next';
import { resolveCanonicalPublicOrigin, STAGING_SITE_ORIGIN } from '@/lib/urlResolver';
import { getBlogFeaturedImage } from '@/lib/blogImages';

export type SeoEntityType = 'page' | 'package' | 'blog' | 'visa' | 'destination' | 'visa_processing';

const DEFAULT_ORIGIN = STAGING_SITE_ORIGIN;
const BRAND = 'British Hajj Travel UK';
const DEFAULT_OG_IMAGE = '/img/logo.png';

export function parseSeoSettings(value: unknown): Record<string, any> {
  if (!value) return {};
  if (typeof value === 'object' && !Array.isArray(value)) {
    const obj = value as Record<string, any>;
    // Recover from corrupted character-indexed objects like {"0":"{","1":"\"",...}
    if ('0' in obj && '1' in obj && obj['0'] === '{') {
      const joined = Object.keys(obj)
        .filter((k) => /^\d+$/.test(k))
        .sort((a, b) => Number(a) - Number(b))
        .map((k) => obj[k])
        .join('');
      return parseSeoSettings(joined);
    }
    return obj;
  }
  if (typeof value !== 'string') return {};
  try {
    let parsed: unknown = JSON.parse(value);
    if (typeof parsed === 'string') {
      parsed = JSON.parse(parsed);
    }
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? (parsed as Record<string, any>) : {};
  } catch {
    return {};
  }
}

export function getPublicOrigin(): string {
  return (resolveCanonicalPublicOrigin() || DEFAULT_ORIGIN).replace(/\/+$/, '');
}

export function normalizeRoutePath(pathname: string): string {
  const raw = String(pathname || '/').trim() || '/';
  let path = raw.startsWith('/') ? raw : `/${raw}`;
  path = path.replace(/\/{2,}/g, '/');
  if (path !== '/') path = path.replace(/\/+$/, '');
  return path || '/';
}

const OWNED_CANONICAL_HOSTS = new Set([
  'britishhajtravel.com', 'www.britishhajtravel.com', 'new.britishhajtravel.com',
]);

/** Trim and normalize canonical URL input without forcing a hardcoded domain. */
export function normalizeCanonicalUrlInput(value: unknown): string {
  const raw = typeof value === 'string' ? value.trim() : '';
  if (!raw) return '';
  if (raw.startsWith('/')) return raw;
  try {
    const parsed = new URL(raw);
    const host = parsed.hostname.toLowerCase();
    const isLocal = host === 'localhost' || host === '127.0.0.1';
    if (!isLocal && parsed.protocol === 'http:') {
      parsed.protocol = 'https:';
    }
    return parsed.toString().replace(/\/+$/, '') || raw;
  } catch {
    return raw;
  }
}

/** A canonical may point to an internal path, the current local/live origin, or a valid HTTP(S) URL without credentials. */
export function validateCanonicalOverride(value: unknown): string | null {
  const raw = typeof value === 'string' ? value.trim() : '';
  if (!raw) return null;
  if (raw.startsWith('/') && !raw.startsWith('//') && !raw.includes('\\') && !/[\r\n]/.test(raw)) return null;
  try {
    const url = new URL(raw);
    if ((url.protocol === 'https:' || url.protocol === 'http:') && url.hostname && !url.username && !url.password) {
      return null;
    }
  } catch { /* Invalid or non-URL input */ }
  return 'Canonical must be a valid internal path (e.g. /flights) or a full HTTP(S) URL.';
}

export function toCanonicalUrl(value: unknown, fallbackPath = '/'): string {
  // Return a site-relative path, leaving the deployment-specific canonical
  // origin to the root Next.js metadataBase setting.
  if (validateCanonicalOverride(value)) return normalizeRoutePath(fallbackPath);
  const raw = typeof value === 'string' ? value.trim() : '';
  if (!raw) return normalizeRoutePath(fallbackPath);
  try {
    const parsed = new URL(raw, 'https://britishhajtravel.com');
    return normalizeRoutePath(parsed.pathname);
  } catch {
    return normalizeRoutePath(fallbackPath);
  }
}

export function toAbsoluteUrl(value: unknown, fallbackPath = '/', configuredOrigin?: string): string {
  const origin = configuredOrigin || getPublicOrigin();
  const raw = String(value || '').trim();
  if (!raw) return `${origin}${normalizeRoutePath(fallbackPath) === '/' ? '' : normalizeRoutePath(fallbackPath)}`;
  try {
    const parsed = new URL(raw, origin);
    return parsed.toString();
  } catch {
    const path = normalizeRoutePath(raw);
    return `${origin}${path === '/' ? '' : path}`;
  }
}

function plainText(value: unknown): string {
  return String(value || '')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function fitText(value: string, maxLength: number): string {
  const clean = plainText(value);
  if (clean.length <= maxLength) return clean;
  const clipped = clean.slice(0, Math.max(1, maxLength - 1));
  const lastSpace = clipped.lastIndexOf(' ');
  return `${(lastSpace > Math.floor(maxLength * 0.65) ? clipped.slice(0, lastSpace) : clipped).replace(/[\s,;:.!-]+$/, '')}…`;
}

function withoutRepeatedBrand(value: string): string {
  let clean = plainText(value);
  const escapedBrand = BRAND.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  clean = clean.replace(new RegExp(`(?:\\s*[|:-]\\s*${escapedBrand}){2,}$`, 'i'), ` | ${BRAND}`);
  clean = clean.replace(new RegExp(`\\s*[|:-]\\s*${escapedBrand}\\s*[|:-]\\s*${escapedBrand}`, 'ig'), ` | ${BRAND}`);
  return clean;
}

function buildTitle(base: string, explicit?: unknown, extra?: string): string {
  const configured = withoutRepeatedBrand(String(explicit || ''));
  // Preserve an explicitly configured value exactly. The SEO audit must see
  // the same over/under-length title that Next.js will render so it can flag it.
  if (configured) return configured;

  const cleanBase = plainText(base) || BRAND;
  const parts = [cleanBase];
  if (extra && !cleanBase.toLowerCase().includes(extra.toLowerCase())) parts.push(extra);
  let title = parts.join(' ');
  if (!title.toLowerCase().includes(BRAND.toLowerCase())) title = `${title} | ${BRAND}`;
  return fitText(title, 60);
}

function buildDescription(explicit: unknown, fallback: string): string {
  const configured = plainText(explicit);
  // Do not silently trim configured descriptions; surface length problems in SEO Center.
  return configured || fitText(fallback, 160);
}

function metadataFromParts({
  title,
  description,
  canonical,
  image,
  imageAlt,
  keywords,
  noIndex,
  noFollow,
  type = 'website',
}: {
  title: string;
  description: string;
  canonical: string;
  image?: unknown;
  imageAlt?: string;
  keywords?: unknown;
  noIndex?: unknown;
  noFollow?: unknown;
  type?: 'website' | 'article';
}): Metadata {
  const rawImage = String(image || DEFAULT_OG_IMAGE).trim();
  // Relative image URLs are resolved by Next.js against the same metadataBase.
  const ogImage = /^https?:\/\//i.test(rawImage)
    ? rawImage
    : normalizeRoutePath(rawImage || '/img/logo.png');
  const keywordValue = Array.isArray(keywords)
    ? keywords.map(String).filter(Boolean)
    : typeof keywords === 'string'
      ? keywords.split(',').map((item) => item.trim()).filter(Boolean)
      : undefined;

  return {
    title,
    description,
    keywords: keywordValue,
    alternates: { canonical },
    // Only emit restrictive per-entity robots directives. Normal index/follow is
    // implicit, which lets the root-level global noindex setting remain authoritative.
    robots: Boolean(noIndex) || Boolean(noFollow)
      ? {
          index: Boolean(noIndex) ? false : undefined,
          follow: Boolean(noFollow) ? false : undefined,
        }
      : undefined,
    openGraph: {
      title,
      description,
      url: canonical,
      siteName: BRAND,
      type,
      images: [{ url: ogImage, width: 1200, height: 630, alt: imageAlt || title }],
    },
    twitter: {
      card: 'summary_large_image',
      title,
      description,
      images: [ogImage],
    },
  };
}

export function buildPageMetadata(page: any, routePath?: string): Metadata {
  const seo = parseSeoSettings(page?.seoData ?? page?.seoSettings);
  const path = normalizeRoutePath(routePath || page?.slug || '/');
  const canonical = toCanonicalUrl(seo.canonicalUrl, path);
  const title = buildTitle(page?.title || 'Home', page?.metaTitle || seo.metaTitle);
  const description = buildDescription(
    page?.metaDescription || seo.metaDescription,
    page?.bannerDescription || `${page?.title || BRAND} information, Hajj and Umrah travel services from ${BRAND}.`,
  );

  return metadataFromParts({
    title,
    description,
    canonical,
    image: seo.ogImageUrl || page?.bannerBgImage,
    imageAlt: seo.ogCardAlt || seo.heroAlt || page?.title,
    keywords: seo.metaKeywords || seo.keywords,
    noIndex: seo.noIndex,
    noFollow: seo.noFollow,
  });
}

export function buildPackageMetadata(pkg: any, slug?: string): Metadata {
  const seo = parseSeoSettings(pkg?.seoData ?? pkg?.seoSettings);
  const cleanSlug = String(slug || pkg?.slug || '').replace(/^\/+/, '');
  const path = `/package/${cleanSlug}`;
  const monthYear = [pkg?.month, pkg?.year].filter(Boolean).join(' ');
  const title = buildTitle(pkg?.title || 'Pilgrimage Package', seo.metaTitle, monthYear || undefined);
  const description = buildDescription(
    seo.metaDescription,
    pkg?.shortDescription || `Book ${pkg?.title || 'this pilgrimage package'} with ${BRAND}. View dates, hotels, pricing and booking details.`,
  );

  return metadataFromParts({
    title,
    description,
    canonical: toCanonicalUrl(seo.canonicalUrl, path),
    image: seo.ogImageUrl || pkg?.featuredImage,
    imageAlt: seo.ogCardAlt || seo.heroAlt || pkg?.title,
    keywords: seo.metaKeywords || seo.keywords,
    noIndex: seo.noIndex || pkg?.status === 'draft' || pkg?.status === 'sold_out',
    noFollow: seo.noFollow,
  });
}

/** Used by both Next metadata and the blog JSON-LD graph. */
export function getBlogCanonicalRoute(blog: any, slug?: string): string {
  const seo = parseSeoSettings(blog?.seoData ?? blog?.seoSettings);
  const cleanSlug = String(slug || blog?.slug || '').replace(/^\/+/, '');
  const path = `/${cleanSlug}`;
  const legacyBlogPath = `/blogs/${cleanSlug}`;
  const configuredCanonical = String(seo.canonicalUrl || '').trim();
  // /blogs/[slug] permanently redirects to the root-level blog URL.
  const canonicalSource = configuredCanonical === legacyBlogPath || configuredCanonical.endsWith(legacyBlogPath)
    ? path
    : configuredCanonical;
  return toCanonicalUrl(canonicalSource, path);
}

export function buildBlogMetadata(blog: any, slug?: string): Metadata {
  const seo = parseSeoSettings(blog?.seoData ?? blog?.seoSettings);
  const cleanSlug = String(slug || blog?.slug || '').replace(/^\/+/, '');
  const title = buildTitle(blog?.title || 'Travel Guide', seo.metaTitle);
  const description = buildDescription(
    seo.metaDescription,
    blog?.excerpt || `Read ${blog?.title || 'this travel guide'} from ${BRAND}.`,
  );

  return metadataFromParts({
    title,
    description,
    canonical: getBlogCanonicalRoute(blog, cleanSlug),
    image: seo.ogImageUrl || getBlogFeaturedImage(blog?.featuredImage),
    imageAlt: seo.ogCardAlt || seo.heroAlt || blog?.title,
    keywords: seo.metaKeywords || seo.keywords,
    noIndex: seo.noIndex || blog?.isPublished === false,
    noFollow: seo.noFollow,
    type: 'article',
  });
}

export function buildVisaMetadata(visa: any, routePath?: string): Metadata {
  const seo = parseSeoSettings(visa?.seoData ?? visa?.seoSettings);
  const path = normalizeRoutePath(routePath || `/saudi-visa#${visa?.slug || ''}`);
  const title = buildTitle(visa?.title || 'Saudi Visa', seo.metaTitle);
  const description = buildDescription(
    seo.metaDescription,
    visa?.shortDescription || `${visa?.title || 'Saudi visa'} information and application support from ${BRAND}.`,
  );

  return metadataFromParts({
    title,
    description,
    canonical: toCanonicalUrl(seo.canonicalUrl, path),
    image: seo.ogImageUrl || visa?.imageUrl,
    imageAlt: seo.ogCardAlt || seo.heroAlt || visa?.title,
    keywords: seo.metaKeywords || seo.keywords,
    noIndex: seo.noIndex || visa?.isPublished === false,
    noFollow: seo.noFollow,
  });
}


export function buildDestinationMetadata(destination: any, slug?: string): Metadata {
  const cleanSlug = String(slug || destination?.slug || '').replace(/^\/+/, '');
  return buildPageMetadata({
    ...destination,
    title: destination?.title || 'Destination',
    metaDescription: destination?.description || undefined,
    bannerBgImage: Array.isArray(destination?.bannerImages) ? destination.bannerImages[0] : destination?.bannerBgImage,
    seoSettings: destination?.seoData ?? destination?.seoSettings,
  }, `/destinations/${cleanSlug}`);
}

export function metadataSnapshot(metadata: Metadata, canonicalOrigin = STAGING_SITE_ORIGIN) {
  const absolutize = (url: string) => url.startsWith('/') ? `${canonicalOrigin.replace(/\/+$/, '')}${url}` : url;
  const title = typeof metadata.title === 'string'
    ? metadata.title
    : (metadata.title && typeof metadata.title === 'object' && 'absolute' in metadata.title ? String(metadata.title.absolute || '') : '');
  const canonicalValue = metadata.alternates?.canonical;
  const canonical = typeof canonicalValue === 'string'
    ? canonicalValue
    : canonicalValue instanceof URL
      ? canonicalValue.toString()
      : '';

  const keywords = Array.isArray(metadata.keywords)
    ? metadata.keywords.map(String).filter(Boolean)
    : typeof metadata.keywords === 'string'
      ? metadata.keywords.split(',').map((item) => item.trim()).filter(Boolean)
      : [];

  const openGraph: any = metadata.openGraph || {};
  const openGraphImages = openGraph.images;
  let ogImage = '';
  if (Array.isArray(openGraphImages) && openGraphImages.length) {
    const first: any = openGraphImages[0];
    ogImage = typeof first === 'string' ? first : first instanceof URL ? first.toString() : String(first?.url || '');
  }

  const twitter: any = metadata.twitter || {};
  const twitterImages = twitter.images;
  let twitterImage = '';
  if (Array.isArray(twitterImages) && twitterImages.length) {
    const first: any = twitterImages[0];
    twitterImage = typeof first === 'string' ? first : first instanceof URL ? first.toString() : String(first?.url || '');
  }

  const robots: any = metadata.robots || {};
  return {
    title,
    description: String(metadata.description || ''),
    keywords,
    canonical: absolutize(canonical),
    robotsIndex: robots.index !== false,
    robotsFollow: robots.follow !== false,
    ogTitle: String(openGraph.title || ''),
    ogDescription: String(openGraph.description || ''),
    ogUrl: absolutize(String(openGraph.url || '')),
    ogImage: absolutize(ogImage),
    twitterCard: String(twitter.card || ''),
    twitterTitle: String(twitter.title || ''),
    twitterDescription: String(twitter.description || ''),
    twitterImage: absolutize(twitterImage),
  };
}

export function buildEntityMetadata(entityType: SeoEntityType, entity: any): Metadata {
  if (entityType === 'package') return buildPackageMetadata(entity, entity?.slug);
  if (entityType === 'blog') return buildBlogMetadata(entity, entity?.slug);
  if (entityType === 'visa') return buildVisaMetadata(entity);
  if (entityType === 'destination') return buildDestinationMetadata(entity, entity?.slug);
  if (entityType === 'visa_processing') {
    const cleanSlug = String(entity?.slug || '').replace(/^\/+/, '');
    return buildPageMetadata(entity, cleanSlug.startsWith('visa-processing/') ? `/${cleanSlug}` : `/visa-processing/${cleanSlug}`);
  }
  return buildPageMetadata(entity, entity?.slug);
}
