export function getOrganizationJsonLd() {
  return {
    '@context': 'https://schema.org',
    '@type': 'TravelAgency',
    '@id': 'https://www.britishhajtravel.com/#organization',
    name: 'British Haj Travel Ltd',
    url: 'https://www.britishhajtravel.com/',
    logo: 'https://www.britishhajtravel.com/images_BHT/branding/footer-logo-1788411772195.png',
    description: 'Licensed British travel agency specializing in Hajj 2027, 5-Star Umrah packages, Saudi visas, airline tickets and luxury pilgrim accommodations.',
    telephone: '+447957197390',
    email: 'info@britishhajtravel.com',
    currenciesAccepted: 'GBP',
    inLanguage: 'en-GB',
    address: {
      '@type': 'PostalAddress',
      streetAddress: '242 Deepdale Road',
      addressLocality: 'Preston',
      addressRegion: 'Lancashire',
      postalCode: 'PR1 6QB',
      addressCountry: 'GB',
    },
    areaServed: {
      '@type': 'Country',
      name: 'United Kingdom',
    },
    priceRange: '£££',
  };
}

export function normalizeIsoCurrency(currency?: string | null): string {
  const raw = (currency || '').trim();
  if (!raw || raw === '£' || raw.toUpperCase() === 'GBP') return 'GBP';
  if (raw === '$' || raw.toUpperCase() === 'USD') return 'USD';
  if (raw === '€' || raw.toUpperCase() === 'EUR') return 'EUR';
  if (raw.toUpperCase() === 'CAD' || raw.toUpperCase() === 'C$') return 'CAD';
  if (raw.toUpperCase() === 'SAR' || raw === '﷼') return 'SAR';
  return /^[A-Z]{3}$/i.test(raw) ? raw.toUpperCase() : 'GBP';
}

import { getLowestPriceOption, getPackagePriceOptions } from './packagePricing';

type PackageSchemaPricing = { price: number | null; currency: string; url?: string; soldOut?: boolean };
const pricingNote = 'Pricing: Coming Soon.';
const packageTypes = new Set(['Product', 'Trip', 'TouristTrip', 'Service']);
const typesOf = (node: any): string[] => (Array.isArray(node?.['@type']) ? node['@type'] : [node?.['@type']]).map((v: unknown) => String(v).split('/').pop() || '');
const isPackageNode = (node: any) => typesOf(node).some(t => packageTypes.has(t));
const isOfferNode = (node: any) => typesOf(node).some(t => t === 'Offer' || t === 'AggregateOffer' || t.endsWith('PriceSpecification'));

export function getPackageSchemaPricing(pkg: any, currency: string, url?: string): PackageSchemaPricing {
  const lowest = getLowestPriceOption(getPackagePriceOptions(pkg));
  return { price: lowest?.priceStatus === 'numeric' ? lowest.price : null, currency: normalizeIsoCurrency(currency), url, soldOut: pkg.status === 'sold_out' };
}

function confirmedOffer(pricing: PackageSchemaPricing) {
  return { '@type': 'Offer', price: pricing.price, priceCurrency: pricing.currency,
    ...(pricing.url ? { url: pricing.url } : {}),
    ...(pricing.soldOut ? { availability: 'https://schema.org/SoldOut' } : {}) };
}

/** Replace stale package offer data with the same authoritative price used by the UI.
 * Preserve other schema nodes (FAQ, breadcrumb, organization, etc.). */
export function sanitizePackageJsonLd(jsonLd: any, pricing: PackageSchemaPricing): any {
  const referencedOffers = new Set<string>();
  function collect(value: any) {
    if (!value || typeof value !== 'object') return;
    if (Array.isArray(value)) { value.forEach(collect); return; }
    if (isPackageNode(value)) {
      const offers = Array.isArray(value.offers) ? value.offers : [value.offers];
      for (const offer of offers) if (typeof offer?.['@id'] === 'string') referencedOffers.add(offer['@id']);
    }
    Object.values(value).forEach(collect);
  }
  collect(jsonLd);
  function visit(value: any): any {
    if (Array.isArray(value)) return value.map(visit).filter(v => v !== undefined);
    if (!value || typeof value !== 'object') return value;
    if (isOfferNode(value) && (referencedOffers.has(value['@id']) || !value['@id'])) return undefined;
    const result: Record<string, any> = {};
    const packageNode = isPackageNode(value);
    for (const [key, child] of Object.entries(value)) {
      if (packageNode && ['offers', 'price', 'priceCurrency', 'priceSpecification', 'lowPrice', 'highPrice'].includes(key)) continue;
      const next = visit(child);
      if (next !== undefined) result[key] = next;
    }
    if (packageNode) {
      const description = typeof value.description === 'string' ? value.description.replace(/\s*Pricing:\s*Coming Soon\.?/gi, '').trim() : '';
      if (pricing.price === null) result.description = [description, pricingNote].filter(Boolean).join(' ');
      else {
        if (description) result.description = description;
        else delete result.description;
        result.offers = confirmedOffer(pricing);
      }
    }
    return result;
  }
  return visit(jsonLd);
}

export function buildPackageSchema(pkg: any, currency: string, url?: string, custom?: any, image?: string) {
  const pricing = getPackageSchemaPricing(pkg, currency, url);
  const fallback = { '@context': 'https://schema.org', '@type': 'Trip', name: pkg.title,
    description: pkg.shortDescription || pkg.description || pkg.title,
    ...(url ? { url } : {}), ...(image ? { image } : {}),
    provider: { '@type': 'TravelAgency', name: 'British Haj Travel Ltd' } };
  const sanitized = sanitizePackageJsonLd(custom, pricing);
  function containsPackage(node: any): boolean {
    if (!node || typeof node !== 'object') return false;
    return isPackageNode(node) || Object.values(node).some(containsPackage);
  }
  if (containsPackage(sanitized)) return sanitized;
  const base = sanitizePackageJsonLd(fallback, pricing);
  if (!sanitized || typeof sanitized !== 'object' || !Object.keys(sanitized).length) return base;
  return Array.isArray(sanitized) ? [...sanitized, base] : [sanitized, base];
}

export function getPackageJsonLd(pkg: { title: string; description: string; price: string; currency: string }) {
  return buildPackageSchema(pkg, pkg.currency);
}

export function buildVideoObjectJsonLd(input: {
  name: string;
  description?: string | null;
  thumbnailUrl?: string | null;
  contentUrl?: string | null;
  embedUrl?: string | null;
  uploadDate?: string | null;
  pageUrl?: string | null;
}) {
  const obj: Record<string, unknown> = {
    '@context': 'https://schema.org',
    '@type': 'VideoObject',
    name: input.name || 'British Haj Travel Video Guide',
    description: input.description || 'Umrah & Hajj travel guidance from British Haj Travel Ltd (ATOL Protected).',
    publisher: {
      '@type': 'Organization',
      name: 'British Haj Travel Ltd',
      logo: {
        '@type': 'ImageObject',
        url: 'https://www.britishhajtravel.com/images_BHT/bht-logo.png',
      },
    },
  };
  if (input.thumbnailUrl) obj.thumbnailUrl = [input.thumbnailUrl];
  if (input.contentUrl) obj.contentUrl = input.contentUrl;
  if (input.embedUrl) obj.embedUrl = input.embedUrl;
  if (input.uploadDate) obj.uploadDate = input.uploadDate;
  if (input.pageUrl) obj.mainEntityOfPage = input.pageUrl;
  return obj;
}

export function buildAeoFaqJsonLd(faqs: Array<{ question: string; answer: string }>) {
  const valid = (faqs || []).filter((f) => f.question?.trim() && f.answer?.trim());
  if (valid.length === 0) return null;
  return {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: valid.map((item) => ({
      '@type': 'Question',
      name: item.question.trim(),
      acceptedAnswer: {
        '@type': 'Answer',
        text: item.answer.trim(),
      },
    })),
  };
}

export function buildGeoSchemaExtension(input: {
  url: string;
  title: string;
  geoSummary?: string | null;
  geoClusters?: string[];
}) {
  if (!input.geoSummary?.trim() && (!input.geoClusters || input.geoClusters.length === 0)) {
    return null;
  }
  return {
    '@context': 'https://schema.org',
    '@type': 'WebPage',
    url: input.url,
    name: input.title,
    ...(input.geoSummary?.trim() ? { abstract: input.geoSummary.trim() } : {}),
    ...(input.geoClusters && input.geoClusters.length > 0 ? { about: input.geoClusters.map((c) => ({ '@type': 'Thing', name: c })) } : {}),
  };
}
