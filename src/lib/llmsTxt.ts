/**
 * LLMs.txt configuration persistence (`site_settings` key `llms_txt_config`),
 * real database link extraction, deterministic Markdown generation, UTF-8 stats,
 * and Next.js cache invalidation.
 */

import { db } from '@/db';
import { blogPosts, packages, sitePages, siteSettings, visaServices } from '@/db/schema';
import { and, asc, desc, eq, isNull, ne } from 'drizzle-orm';
import { revalidatePath, updateTag } from 'next/cache';
import { computeContentHash, normalizeAiTxtPath, normalizeOptionalHttpUrl, sanitizeSingleLine } from '@/lib/aiTxtGenerator';
import { getSeoIntelligenceSettings } from '@/actions/pageActions';
import { resolveCanonicalPublicOrigin } from '@/lib/urlResolver';
import type { LlmsTxtConfig, LlmsTxtCustomLink, LlmsTxtLinkItem, LlmsTxtStats } from '@/lib/aiTxtTypes';

export const LLMS_TXT_SETTINGS_KEY = 'llms_txt_config';
export const LLMS_TXT_CONTENT_TYPE = 'text/markdown; charset=utf-8';
export const LLMS_TXT_CACHE_CONTROL = 'public, max-age=3600, s-maxage=86400, stale-while-revalidate=3600';

export const DEFAULT_LLMS_TXT_CONFIG: LlmsTxtConfig = {
  enabled: false,
  siteTitle: 'British Hajj Travel',
  summary:
    'Trusted UK Hajj, Umrah, and Saudi Visa travel specialist providing guided pilgrimage packages, travel advice, and support.',
  additionalNotes: '',
  sections: {
    pages: true,
    hajjPackages: true,
    umrahPackages: true,
    visaServices: true,
    guides: true,
    blogPosts: true,
    faqs: true,
  },
  maxLinksPerSection: 25,
  customLinks: [],
  excludedPaths: ['/admin/', '/api/', '/letstravel'],
  lastGeneratedAt: null,
  contentHash: null,
};

function normalizeCustomLinks(raw: unknown): LlmsTxtCustomLink[] {
  if (!Array.isArray(raw)) return [];
  const out: LlmsTxtCustomLink[] = [];
  const seen = new Set<string>();
  for (let i = 0; i < raw.length && out.length < 100; i++) {
    const entry = raw[i];
    if (!entry || typeof entry !== 'object') continue;
    const obj = entry as Record<string, unknown>;
    const title = sanitizeSingleLine(obj.title, 180);
    const rawUrl = typeof obj.url === 'string' ? obj.url.trim() : '';
    if (!title || !rawUrl) continue;

    let validUrl = '';
    if (rawUrl.startsWith('/')) {
      const normPath = normalizeAiTxtPath(rawUrl);
      if (!normPath.valid) continue;
      validUrl = normPath.path;
    } else {
      const normHttp = normalizeOptionalHttpUrl(rawUrl);
      if (!normHttp.valid || !normHttp.value) continue;
      validUrl = normHttp.value;
    }

    const id = sanitizeSingleLine(obj.id, 64) || `custom-${i + 1}`;
    const dedupeKey = `${title.toLowerCase()}|${validUrl.toLowerCase()}`;
    if (seen.has(dedupeKey)) continue;
    seen.add(dedupeKey);

    const description = sanitizeSingleLine(obj.description, 260);
    out.push({
      id,
      title,
      url: validUrl,
      ...(description ? { description } : {}),
    });
  }
  return out;
}

function normalizeExcludedPaths(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [...DEFAULT_LLMS_TXT_CONFIG.excludedPaths];
  const out: string[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    if (out.length >= 200) break;
    const norm = normalizeAiTxtPath(item);
    if (!norm.valid || seen.has(norm.path)) continue;
    seen.add(norm.path);
    out.push(norm.path);
  }
  return out;
}

function isUrlExcluded(url: string, canonicalOrigin: string, excludedPaths: string[]): boolean {
  if (excludedPaths.length === 0) return false;
  let pathname = url;
  if (url.startsWith(canonicalOrigin)) {
    pathname = url.slice(canonicalOrigin.length) || '/';
  } else {
    try {
      pathname = new URL(url).pathname || '/';
    } catch {
      pathname = url;
    }
  }
  return excludedPaths.some((excl) => {
    if (excl === '/') return pathname === '/';
    return pathname === excl || pathname.startsWith(excl) || (excl.endsWith('/') && pathname === excl.slice(0, -1));
  });
}

function safeJsonParse<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw || typeof raw !== 'string') return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function normalizeLlmsTxtConfig(input?: Partial<LlmsTxtConfig> | null): LlmsTxtConfig {
  const src = input && typeof input === 'object' ? input : {};
  const maxLinks = Number.isFinite(Number(src.maxLinksPerSection))
    ? Math.min(100, Math.max(1, Math.round(Number(src.maxLinksPerSection))))
    : DEFAULT_LLMS_TXT_CONFIG.maxLinksPerSection;

  return {
    enabled: typeof src.enabled === 'boolean' ? src.enabled : DEFAULT_LLMS_TXT_CONFIG.enabled,
    siteTitle: sanitizeSingleLine(src.siteTitle, 160) || DEFAULT_LLMS_TXT_CONFIG.siteTitle,
    summary: sanitizeSingleLine(src.summary, 600) || DEFAULT_LLMS_TXT_CONFIG.summary,
    additionalNotes:
      typeof src.additionalNotes === 'string'
        ? src.additionalNotes.replace(/\r\n/g, '\n').replace(/\0/g, '').trim().slice(0, 2000)
        : '',
    sections: {
      pages:
        typeof src.sections?.pages === 'boolean' ? src.sections.pages : DEFAULT_LLMS_TXT_CONFIG.sections.pages,
      hajjPackages:
        typeof src.sections?.hajjPackages === 'boolean'
          ? src.sections.hajjPackages
          : DEFAULT_LLMS_TXT_CONFIG.sections.hajjPackages,
      umrahPackages:
        typeof src.sections?.umrahPackages === 'boolean'
          ? src.sections.umrahPackages
          : DEFAULT_LLMS_TXT_CONFIG.sections.umrahPackages,
      visaServices:
        typeof src.sections?.visaServices === 'boolean'
          ? src.sections.visaServices
          : DEFAULT_LLMS_TXT_CONFIG.sections.visaServices,
      guides:
        typeof src.sections?.guides === 'boolean' ? src.sections.guides : DEFAULT_LLMS_TXT_CONFIG.sections.guides,
      blogPosts:
        typeof src.sections?.blogPosts === 'boolean'
          ? src.sections.blogPosts
          : DEFAULT_LLMS_TXT_CONFIG.sections.blogPosts,
      faqs:
        typeof src.sections?.faqs === 'boolean' ? src.sections.faqs : DEFAULT_LLMS_TXT_CONFIG.sections.faqs,
    },
    maxLinksPerSection: maxLinks,
    customLinks: normalizeCustomLinks(src.customLinks),
    excludedPaths:
      src.excludedPaths !== undefined
        ? normalizeExcludedPaths(src.excludedPaths)
        : [...DEFAULT_LLMS_TXT_CONFIG.excludedPaths],
    lastGeneratedAt: typeof src.lastGeneratedAt === 'string' ? src.lastGeneratedAt : null,
    contentHash: typeof src.contentHash === 'string' ? src.contentHash : null,
  };
}

export async function getLlmsTxtConfig(): Promise<LlmsTxtConfig> {
  try {
    const rows = await db
      .select({ value: siteSettings.value })
      .from(siteSettings)
      .where(eq(siteSettings.key, LLMS_TXT_SETTINGS_KEY))
      .limit(1);
    if (rows.length === 0) return { ...DEFAULT_LLMS_TXT_CONFIG };
    const parsed = safeJsonParse<Partial<LlmsTxtConfig>>(rows[0].value, {});
    return normalizeLlmsTxtConfig(parsed);
  } catch (error) {
    console.error('[llmsTxt] Failed to load config:', error);
    return { ...DEFAULT_LLMS_TXT_CONFIG };
  }
}

export async function saveLlmsTxtConfig(partial: Partial<LlmsTxtConfig>): Promise<LlmsTxtConfig> {
  const existing = await getLlmsTxtConfig();
  const merged = normalizeLlmsTxtConfig({
    ...existing,
    ...partial,
    sections: {
      ...existing.sections,
      ...(partial.sections ?? {}),
    },
  });

  const payload = JSON.stringify(merged);
  const rows = await db
    .select({ id: siteSettings.id })
    .from(siteSettings)
    .where(eq(siteSettings.key, LLMS_TXT_SETTINGS_KEY))
    .limit(1);

  if (rows.length > 0) {
    await db
      .update(siteSettings)
      .set({ value: payload })
      .where(eq(siteSettings.key, LLMS_TXT_SETTINGS_KEY));
  } else {
    await db.insert(siteSettings).values({
      key: LLMS_TXT_SETTINGS_KEY,
      value: payload,
    });
  }

  invalidateLlmsTxtCache();
  return merged;
}

export function invalidateLlmsTxtCache(): void {
  try {
    revalidatePath('/llms.txt');
  } catch {
    // ignore outside request context
  }
  try {
    updateTag('llms-txt');
  } catch {
    // ignore outside server action context
  }
}

function escapeMdTitle(text: string): string {
  return sanitizeSingleLine(text, 180).replace(/[\[\]]/g, '');
}

function formatLinkLine(item: LlmsTxtLinkItem): string {
  const title = escapeMdTitle(item.title) || item.url;
  const desc = item.description ? sanitizeSingleLine(item.description, 220) : '';
  return desc ? `- [${title}](${item.url}): ${desc}` : `- [${title}](${item.url})`;
}

export interface LlmsTxtGeneratedResult {
  content: string;
  stats: LlmsTxtStats;
  canonicalOrigin: string;
  publicUrl: string;
}

/**
 * Generates deterministic Markdown `/llms.txt` content directly from live published DB rows.
 */
export async function generateLlmsTxt(configOverride?: LlmsTxtConfig): Promise<LlmsTxtGeneratedResult> {
  const config = configOverride ?? (await getLlmsTxtConfig());
  const seoSettings = await getSeoIntelligenceSettings().catch(() => null);
  const canonicalOrigin = resolveCanonicalPublicOrigin(seoSettings ?? undefined).replace(/\/+$/, '');
  const limit = config.maxLinksPerSection || 25;

  const sectionBuckets: Array<{ heading: string; key: string; items: LlmsTxtLinkItem[] }> = [];

  if (config.sections.pages) {
    const rows = await db
      .select({ title: sitePages.title, slug: sitePages.slug, metaDescription: sitePages.metaDescription })
      .from(sitePages)
      .where(and(eq(sitePages.status, 'published'), isNull(sitePages.guideCategory)))
      .orderBy(asc(sitePages.title))
      .limit(limit)
      .catch(() => []);
    sectionBuckets.push({
      heading: 'Pages',
      key: 'pages',
      items: rows.map((r) => ({
        title: r.title,
        url: r.slug === 'home' || r.slug === '/' ? `${canonicalOrigin}/` : `${canonicalOrigin}/${r.slug.replace(/^\/+/, '')}`,
        description: r.metaDescription || undefined,
      })),
    });
  }

  if (config.sections.hajjPackages) {
    const rows = await db
      .select({ title: packages.title, slug: packages.slug, shortDescription: packages.shortDescription })
      .from(packages)
      .where(and(eq(packages.type, 'hajj'), ne(packages.status, 'draft')))
      .orderBy(desc(packages.isFeatured), asc(packages.title))
      .limit(limit)
      .catch(() => []);
    sectionBuckets.push({
      heading: 'Hajj Packages',
      key: 'hajjPackages',
      items: rows.map((r) => ({
        title: r.title,
        url: `${canonicalOrigin}/hajj-packages/${r.slug}`,
        description: r.shortDescription || undefined,
      })),
    });
  }

  if (config.sections.umrahPackages) {
    const rows = await db
      .select({ title: packages.title, slug: packages.slug, shortDescription: packages.shortDescription })
      .from(packages)
      .where(and(eq(packages.type, 'umrah'), ne(packages.status, 'draft')))
      .orderBy(desc(packages.isFeatured), asc(packages.title))
      .limit(limit)
      .catch(() => []);
    sectionBuckets.push({
      heading: 'Umrah Packages',
      key: 'umrahPackages',
      items: rows.map((r) => ({
        title: r.title,
        url: `${canonicalOrigin}/umrah-packages/${r.slug}`,
        description: r.shortDescription || undefined,
      })),
    });
  }

  if (config.sections.visaServices) {
    const rows = await db
      .select({ title: visaServices.title, slug: visaServices.slug, shortDescription: visaServices.shortDescription })
      .from(visaServices)
      .where(eq(visaServices.isPublished, true))
      .orderBy(asc(visaServices.displayOrder), asc(visaServices.title))
      .limit(limit)
      .catch(() => []);
    sectionBuckets.push({
      heading: 'Visa Services',
      key: 'visaServices',
      items: rows.map((r) => ({
        title: r.title,
        url: `${canonicalOrigin}/visa-services/${r.slug}`,
        description: r.shortDescription || undefined,
      })),
    });
  }

  if (config.sections.guides) {
    const hajjGuides = await db
      .select({
        title: sitePages.title,
        slug: sitePages.slug,
        guideCategory: sitePages.guideCategory,
        metaDescription: sitePages.metaDescription,
      })
      .from(sitePages)
      .where(and(eq(sitePages.status, 'published'), eq(sitePages.guideCategory, 'hajj')))
      .orderBy(asc(sitePages.title))
      .limit(Math.ceil(limit / 2))
      .catch(() => []);
    const umrahGuides = await db
      .select({
        title: sitePages.title,
        slug: sitePages.slug,
        guideCategory: sitePages.guideCategory,
        metaDescription: sitePages.metaDescription,
      })
      .from(sitePages)
      .where(and(eq(sitePages.status, 'published'), eq(sitePages.guideCategory, 'umrah')))
      .orderBy(asc(sitePages.title))
      .limit(Math.ceil(limit / 2))
      .catch(() => []);
    const combined = [...hajjGuides, ...umrahGuides].slice(0, limit);
    sectionBuckets.push({
      heading: 'Guides',
      key: 'guides',
      items: combined.map((r) => ({
        title: r.title,
        url: `${canonicalOrigin}/guides/${r.guideCategory}/${r.slug.replace(/^\/+/, '')}`,
        description: r.metaDescription || undefined,
      })),
    });
  }

  if (config.sections.blogPosts) {
    const rows = await db
      .select({ title: blogPosts.title, slug: blogPosts.slug, excerpt: blogPosts.excerpt })
      .from(blogPosts)
      .where(eq(blogPosts.isPublished, true))
      .orderBy(desc(blogPosts.publishedAt), desc(blogPosts.id))
      .limit(limit)
      .catch(() => []);
    sectionBuckets.push({
      heading: 'Blog & Articles',
      key: 'blogPosts',
      items: rows
        .filter((r) => Boolean(r.slug))
        .map((r) => ({
          title: r.title,
          url: `${canonicalOrigin}/blog/${r.slug}`,
          description: r.excerpt || undefined,
        })),
    });
  }

  if (config.sections.faqs) {
    const rows = await db
      .select({ title: blogPosts.title, slug: blogPosts.slug, faqs: blogPosts.faqs })
      .from(blogPosts)
      .where(eq(blogPosts.isPublished, true))
      .orderBy(desc(blogPosts.publishedAt), desc(blogPosts.id))
      .limit(limit * 2)
      .catch(() => []);
    const faqItems: LlmsTxtLinkItem[] = [];
    for (const r of rows) {
      if (!r.slug || !r.faqs) continue;
      const items = (r.faqs as { items?: Array<{ question?: string }> }).items;
      if (!Array.isArray(items) || items.length === 0) continue;
      faqItems.push({
        title: `${r.title} — FAQs`,
        url: `${canonicalOrigin}/blog/${r.slug}#faqs`,
        description: `${items.length} frequently asked question${items.length === 1 ? '' : 's'}`,
      });
      if (faqItems.length >= limit) break;
    }
    sectionBuckets.push({
      heading: 'FAQs',
      key: 'faqs',
      items: faqItems,
    });
  }

  if (config.customLinks.length > 0) {
    sectionBuckets.push({
      heading: 'Custom Links',
      key: 'customLinks',
      items: config.customLinks.map((link) => ({
        title: link.title,
        url: link.url.startsWith('/') ? `${canonicalOrigin}${link.url}` : link.url,
        description: link.description || undefined,
      })),
    });
  }

  const lines: string[] = [];
  lines.push(`# ${config.siteTitle}`);
  lines.push('');
  lines.push(`> ${config.summary}`);
  if (config.additionalNotes.trim()) {
    lines.push('');
    lines.push(config.additionalNotes.trim());
  }

  const sectionCounts: Record<string, number> = {};
  let totalLinks = 0;

  for (const bucket of sectionBuckets) {
    const filteredItems =
      bucket.key === 'customLinks'
        ? bucket.items
        : bucket.items.filter((item) => !isUrlExcluded(item.url, canonicalOrigin, config.excludedPaths));
    sectionCounts[bucket.key] = filteredItems.length;
    if (filteredItems.length === 0) continue;
    lines.push('');
    lines.push(`## ${bucket.heading}`);
    lines.push('');
    for (const item of filteredItems) {
      lines.push(formatLinkLine(item));
      totalLinks++;
    }
  }

  const content = `${lines.join('\n')}\n`;
  const contentHash = computeContentHash(content);
  const stats: LlmsTxtStats = {
    totalLines: content.replace(/\n$/, '').split('\n').length,
    utf8Bytes: Buffer.byteLength(content, 'utf8'),
    totalLinks,
    sectionCounts,
    contentHash,
  };

  return {
    content,
    stats,
    canonicalOrigin,
    publicUrl: `${canonicalOrigin}/llms.txt`,
  };
}
