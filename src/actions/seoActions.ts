'use server';

import { buildPackageSchema } from '@/lib/jsonLd';
import { getCurrencyConfiguration } from '@/lib/currencyService';
import { getSeoIntelligenceSettings } from '@/actions/pageActions';
import { resolveCanonicalPublicOrigin } from '@/lib/urlResolver';
import { requireAdmin } from '@/lib/requireAdmin';
import { validateSeoText } from '@/lib/seoLimits';

import { db } from '@/db';
import { blogPosts, destinations, packages, packagePrices, sitePages, siteSettings, visaProcessing, visaServices } from '@/db/schema';
import { eq, like } from 'drizzle-orm';
import { revalidatePath, updateTag } from 'next/cache';
import { getCurrentSession } from '@/lib/auth';
import { logAdminActivityAction } from '@/actions/activityActions';
import { writeBackendLog, databaseErrorCode } from '@/lib/backendLogger';
import {
  buildEntityMetadata,
  metadataSnapshot,
  normalizeCanonicalUrlInput,
  parseSeoSettings,
  validateCanonicalOverride,
  toAbsoluteUrl,
  type SeoEntityType,
} from '@/lib/seoMetadata';

export type SeoAuditIssue = {
  code: string;
  severity: 'error' | 'warning' | 'info';
  message: string;
};

export type SeoAuditItem = {
  key: string;
  entityType: SeoEntityType;
  entityId: number;
  title: string;
  slug: string;
  route: string;
  status: string;
  score: number;
  issues: SeoAuditIssue[];
  metadata: {
    title: string;
    description: string;
    keywords: string[];
    canonical: string;
    robotsIndex: boolean;
    robotsFollow: boolean;
    ogTitle: string;
    ogDescription: string;
    ogUrl: string;
    ogImage: string;
    twitterCard: string;
    twitterTitle: string;
    twitterDescription: string;
    twitterImage: string;
  };
  seoData: Record<string, any>;
};

async function requireAdminSession() {
  return requireAdmin(['admin', 'seo_manager', 'content_editor']);
}

function toNumberId(value: number | string): number {
  const id = Number(value);
  if (!Number.isInteger(id) || id <= 0) throw new Error('Invalid SEO entity ID.');
  return id;
}

function mergePageSeo(row: any, legacySeo: any = null) {
  const stored = parseSeoSettings(row?.seoSettings);
  const legacy = parseSeoSettings(legacySeo);
  return {
    ...legacy,
    ...stored,
    metaTitle: row?.metaTitle || stored.metaTitle || legacy.metaTitle || '',
    metaDescription: row?.metaDescription || stored.metaDescription || legacy.metaDescription || '',
  };
}

async function getLegacyPageSeo(pageId: number) {
  try {
    const rows = await db
      .select({ value: siteSettings.value })
      .from(siteSettings)
      .where(eq(siteSettings.key, `page_seo_${pageId}`))
      .limit(1);
    return rows[0]?.value || null;
  } catch {
    return null;
  }
}

async function packageSchemaForRow(row: any, custom: any) {
  const [prices, currency, settings] = await Promise.all([
    db.select().from(packagePrices).where(eq(packagePrices.packageId, row.id)),
    getCurrencyConfiguration(), getSeoIntelligenceSettings(),
  ]);
  const origin = resolveCanonicalPublicOrigin(settings);
  const url = new URL(`/package/${row.slug}`, origin).href;
  return buildPackageSchema({ ...row, prices }, currency.code, url, custom, row.featuredImage ? toAbsoluteUrl(row.featuredImage, '', origin) : undefined);
}

export async function normalizePackageSchemaAction(rawId: number | string, payload: unknown) {
  await requireAdminSession();
  const id = toNumberId(rawId);
  const [row] = await db.select().from(packages).where(eq(packages.id, id)).limit(1);
  if (!row) throw new Error('Package not found.');
  const custom = typeof payload === 'string' ? JSON.parse(payload) : payload;
  if (!custom || typeof custom !== 'object') throw new Error('JSON-LD must be an object or array.');
  return await packageSchemaForRow(row, custom);
}

export async function getEntitySeoAction(entityType: SeoEntityType, rawId: number | string) {
  await requireAdminSession();
  const id = toNumberId(rawId);

  if (entityType === 'page') {
    const rows = await db.select().from(sitePages).where(eq(sitePages.id, id)).limit(1);
    if (!rows.length) return null;
    return mergePageSeo(rows[0], await getLegacyPageSeo(id));
  }
  if (entityType === 'package') {
    const [row] = await db.select().from(packages).where(eq(packages.id, id)).limit(1);
    if (!row) return null;
    const parsed = parseSeoSettings(row.seoSettings);
    let custom: any;
    try { custom = typeof parsed.jsonLdPayload === 'string' && parsed.jsonLdPayload.trim() ? JSON.parse(parsed.jsonLdPayload) : parsed.jsonLdPayload; } catch { custom = undefined; }
    parsed.jsonLdPayload = JSON.stringify(await packageSchemaForRow(row, custom), null, 2);
    return parsed;
  }
  if (entityType === 'blog') {
    const rows = await db.select({ seoSettings: blogPosts.seoSettings }).from(blogPosts).where(eq(blogPosts.id, id)).limit(1);
    return rows.length ? parseSeoSettings(rows[0].seoSettings) : null;
  }
  if (entityType === 'visa') {
    const rows = await db.select({ seoSettings: visaServices.seoSettings }).from(visaServices).where(eq(visaServices.id, id)).limit(1);
    return rows.length ? parseSeoSettings(rows[0].seoSettings) : null;
  }
  if (entityType === 'destination') {
    const rows = await db.select({ seoSettings: destinations.seoSettings }).from(destinations).where(eq(destinations.id, id)).limit(1);
    return rows.length ? parseSeoSettings(rows[0].seoSettings) : null;
  }
  return null;
}

export async function saveEntitySeoAction(entityType: SeoEntityType, rawId: number | string, seoData: any) {
  try {
    await requireAdminSession();
    const id = toNumberId(rawId);
    const cleanSeo: Record<string, any> = {
      ...parseSeoSettings(seoData),
      updatedAt: new Date().toISOString(),
    };
    if (cleanSeo.canonicalUrl) {
      cleanSeo.canonicalUrl = normalizeCanonicalUrlInput(cleanSeo.canonicalUrl);
    }
    const seoError = validateSeoText(cleanSeo) || validateCanonicalOverride(cleanSeo.canonicalUrl);
    if (seoError) return { success: false, error: seoError };

    let entityTitle = `${entityType} #${id}`;
    let publicPath = '/';
    let previousSeo: unknown = null;

    if (entityType === 'page') {
      const rows = await db.select().from(sitePages).where(eq(sitePages.id, id)).limit(1);
      if (!rows.length) return { success: false, error: 'Page not found.' };
      entityTitle = rows[0].title;
      publicPath = rows[0].slug || '/';
      previousSeo = parseSeoSettings(rows[0].seoSettings);
      await db.update(sitePages).set({
        metaTitle: cleanSeo.metaTitle || null,
        metaDescription: cleanSeo.metaDescription || null,
        seoSettings: cleanSeo,
        updatedAt: new Date(),
      }).where(eq(sitePages.id, id));
    } else if (entityType === 'package') {
      const rows = await db.select().from(packages).where(eq(packages.id, id)).limit(1);
      if (!rows.length) return { success: false, error: 'Package not found.' };
      entityTitle = rows[0].title;
      publicPath = `/package/${rows[0].slug}`;
      previousSeo = parseSeoSettings(rows[0].seoSettings);
      if (cleanSeo.jsonLdPayload) {
        let custom: any;
        try { custom = typeof cleanSeo.jsonLdPayload === 'string' ? JSON.parse(cleanSeo.jsonLdPayload) : cleanSeo.jsonLdPayload; }
        catch { return { success: false, error: 'Invalid JSON-LD. Correct the JSON before saving.' }; }
        if (!custom || typeof custom !== 'object') return { success: false, error: 'JSON-LD must be an object or array.' };
        cleanSeo.jsonLdPayload = JSON.stringify(await packageSchemaForRow(rows[0], custom), null, 2);
      }
      await db.update(packages).set({ seoSettings: cleanSeo, updatedAt: new Date() }).where(eq(packages.id, id));
    } else if (entityType === 'blog') {
      const rows = await db.select().from(blogPosts).where(eq(blogPosts.id, id)).limit(1);
      if (!rows.length) return { success: false, error: 'Blog not found.' };
      entityTitle = rows[0].title;
      publicPath = `/${rows[0].slug || ''}`;
      previousSeo = parseSeoSettings(rows[0].seoSettings);
      await db.update(blogPosts).set({ seoSettings: cleanSeo, updatedAt: new Date() }).where(eq(blogPosts.id, id));
    } else if (entityType === 'visa') {
      const rows = await db.select().from(visaServices).where(eq(visaServices.id, id)).limit(1);
      if (!rows.length) return { success: false, error: 'Visa service not found.' };
      entityTitle = rows[0].title;
      publicPath = '/saudi-visa';
      previousSeo = parseSeoSettings(rows[0].seoSettings);
      await db.update(visaServices).set({ seoSettings: cleanSeo }).where(eq(visaServices.id, id));
    } else if (entityType === 'destination') {
      const rows = await db.select().from(destinations).where(eq(destinations.id, id)).limit(1);
      if (!rows.length) return { success: false, error: 'Destination not found.' };
      entityTitle = rows[0].title;
      publicPath = `/destinations/${rows[0].slug}`;
      previousSeo = parseSeoSettings(rows[0].seoSettings);
      await db.update(destinations).set({ seoSettings: cleanSeo, updatedAt: new Date() }).where(eq(destinations.id, id));
    } else if (entityType === 'visa_processing') {
      const rows = await db.select().from(visaProcessing).where(eq(visaProcessing.id, id)).limit(1);
      if (!rows.length) return { success: false, error: 'Visa processing page not found.' };
      entityTitle = rows[0].title;
      const cleanSlug = String(rows[0].slug || '').replace(/^\/+/, '');
      publicPath = cleanSlug.startsWith('visa-processing/') ? `/${cleanSlug}` : `/visa-processing/${cleanSlug}`;
      previousSeo = parseSeoSettings(rows[0].seoSettings);
      await db.update(visaProcessing).set({ seoSettings: cleanSeo, updatedAt: new Date() }).where(eq(visaProcessing.id, id));
    }

    await logAdminActivityAction({
      type: entityType === 'package' ? 'packages' : entityType === 'visa' ? 'visas' : entityType === 'blog' ? 'blogs' : entityType === 'destination' ? 'destinations' : 'pages',
      action: `Updated ${entityType[0].toUpperCase()}${entityType.slice(1)} SEO`,
      details: `SEO metadata updated for ${entityTitle}`,
      previousEntry: previousSeo,
      newEntry: cleanSeo,
    });

    revalidatePath(publicPath);
    revalidatePath('/admin/seo');
    revalidatePath('/admin/pages');
    revalidatePath('/admin/blogs');
    revalidatePath('/admin/hajj-packages');
    revalidatePath('/admin/umrah-packages');
    updateTag('pages');
    updateTag('blogs');

    return { success: true };
  } catch (err: any) {
    console.error('saveEntitySeoAction error:', err);
    await writeBackendLog({ severity: 'error', category: 'SEO Center', source: 'seoActions.saveEntitySeoAction', message: `Failed saving ${entityType} SEO (${databaseErrorCode(err)})` });
    return { success: false, error: err.message || 'Failed to save SEO settings.' };
  }
}

function auditSingleItem(item: Omit<SeoAuditItem, 'score' | 'issues'>): SeoAuditItem {
  const issues: SeoAuditIssue[] = [];
  const m = item.metadata;
  const { title, description, canonical, robotsIndex, robotsFollow } = m;

  if (!title.trim()) issues.push({ code: 'missing_title', severity: 'error', message: 'Missing metadata title.' });
  else if (title.length < 30) issues.push({ code: 'short_title', severity: 'warning', message: `Title is short (${title.length} characters). Aim for about 30-60.` });
  else if (title.length > 60) issues.push({ code: 'long_title', severity: 'warning', message: `Title is long (${title.length} characters). Keep it at 60 or fewer.` });

  if (!description.trim()) issues.push({ code: 'missing_description', severity: 'error', message: 'Missing meta description.' });
  else if (description.length < 70) issues.push({ code: 'short_description', severity: 'warning', message: `Description is short (${description.length} characters).` });
  else if (description.length > 160) issues.push({ code: 'long_description', severity: 'warning', message: `Description is long (${description.length} characters).` });

  if (!canonical.trim()) issues.push({ code: 'missing_canonical', severity: 'error', message: 'Missing canonical URL.' });
  else {
    try {
      const parsed = new URL(canonical);
      if (parsed.protocol !== 'https:') issues.push({ code: 'canonical_protocol', severity: 'warning', message: 'Canonical URL should use HTTPS.' });
    } catch {
      issues.push({ code: 'invalid_canonical', severity: 'error', message: 'Canonical URL is invalid.' });
    }
  }

  if (!m.ogTitle.trim()) issues.push({ code: 'missing_og_title', severity: 'warning', message: 'Missing Open Graph title.' });
  if (!m.ogDescription.trim()) issues.push({ code: 'missing_og_description', severity: 'warning', message: 'Missing Open Graph description.' });
  if (!m.ogUrl.trim()) issues.push({ code: 'missing_og_url', severity: 'warning', message: 'Missing Open Graph URL.' });
  if (!m.ogImage.trim()) issues.push({ code: 'missing_og_image', severity: 'warning', message: 'Missing Open Graph image.' });

  if (!m.twitterCard.trim()) issues.push({ code: 'missing_twitter_card', severity: 'warning', message: 'Missing Twitter/X card type.' });
  if (!m.twitterTitle.trim()) issues.push({ code: 'missing_twitter_title', severity: 'warning', message: 'Missing Twitter/X title.' });
  if (!m.twitterDescription.trim()) issues.push({ code: 'missing_twitter_description', severity: 'warning', message: 'Missing Twitter/X description.' });
  if (!m.twitterImage.trim()) issues.push({ code: 'missing_twitter_image', severity: 'warning', message: 'Missing Twitter/X image.' });

  if (!robotsIndex && item.status === 'published') issues.push({ code: 'published_noindex', severity: 'warning', message: 'Published content is set to noindex.' });
  if (!robotsFollow && item.status === 'published') issues.push({ code: 'published_nofollow', severity: 'warning', message: 'Published content is set to nofollow.' });

  // Meta keywords are surfaced for completeness because the admin explicitly manages
  // them, but absence is informational only; modern search ranking does not require them.
  if (m.keywords.length === 0) issues.push({ code: 'meta_keywords_empty', severity: 'info', message: 'No meta keywords are configured (optional).' });

  const seo = item.seoData || {};
  const canonicalIssue = validateCanonicalOverride(seo.canonicalUrl);
  if (canonicalIssue) issues.push({code:'invalid_saved_canonical',severity:'error',message:canonicalIssue});
  if (!seo.schemaType && !seo.jsonLdPayload) issues.push({ code: 'schema_missing', severity: 'info', message: 'No custom schema type/JSON-LD is configured.' });
  if (!seo.heroAlt) issues.push({ code: 'hero_alt_missing', severity: 'info', message: 'Hero image alt text is not configured in SEO Center.' });

  const score = Math.max(0, 100 - issues.reduce((total, issue) => total + (issue.severity === 'error' ? 22 : issue.severity === 'warning' ? 8 : 2), 0));
  return { ...item, issues, score };
}

export async function getSeoAuditReportAction(): Promise<SeoAuditItem[]> {
  await requireAdminSession();

  const [pageRows, packageRows, blogRows, destinationRows, visaServiceRows, visaProcessingRows, legacySeoRows] = await Promise.all([
    db.select().from(sitePages),
    db.select().from(packages),
    db.select().from(blogPosts),
    db.select().from(destinations),
    db.select().from(visaServices),
    db.select().from(visaProcessing),
    db.select({key:siteSettings.key,value:siteSettings.value}).from(siteSettings).where(like(siteSettings.key, 'page\\_seo\\_%')),
  ]);
  const legacySeoById = new Map(legacySeoRows.filter(row => /^page_seo_\d+$/.test(row.key)).map(row => [Number(row.key.replace(/^page_seo_/, '')), row.value]));

  const canonicalOrigin = resolveCanonicalPublicOrigin(await getSeoIntelligenceSettings());
  const items: SeoAuditItem[] = [];

  for (const row of pageRows) {
    const seoData = mergePageSeo(row, legacySeoById.get(row.id));
    const entity = { ...row, seoData };
    const metadata = metadataSnapshot(buildEntityMetadata('page', entity), canonicalOrigin);
    items.push(auditSingleItem({
      key: `page:${row.id}`,
      entityType: 'page',
      entityId: row.id,
      title: row.title,
      slug: row.slug,
      route: row.slug || '/',
      status: row.status,
      metadata,
      seoData,
    }));
  }

  for (const row of packageRows) {
    const seoData = parseSeoSettings(row.seoSettings);
    const entity = { ...row, seoData };
    const metadata = metadataSnapshot(buildEntityMetadata('package', entity), canonicalOrigin);
    items.push(auditSingleItem({
      key: `package:${row.id}`,
      entityType: 'package',
      entityId: row.id,
      title: row.title,
      slug: row.slug,
      route: `/package/${row.slug}`,
      status: row.status === 'draft' ? 'draft' : 'published',
      metadata,
      seoData,
    }));
  }

  for (const row of blogRows) {
    const seoData = parseSeoSettings(row.seoSettings);
    const entity = { ...row, seoData };
    const metadata = metadataSnapshot(buildEntityMetadata('blog', entity), canonicalOrigin);
    items.push(auditSingleItem({
      key: `blog:${row.id}`,
      entityType: 'blog',
      entityId: row.id,
      title: row.title,
      slug: row.slug || '',
      route: `/${row.slug || ''}`,
      status: row.isPublished ? 'published' : 'draft',
      metadata,
      seoData,
    }));
  }

  // Destination detail URLs without a dedicated CMS page use destination SEO directly.
  // If a CMS page exists for the same URL, audit only that page to avoid double-counting.
  const cmsRoutes = new Set(pageRows.map((row) => String(row.slug || '/').replace(/\/+$/, '') || '/'));
  for (const row of destinationRows) {
    const route = `/destinations/${row.slug}`;
    if (cmsRoutes.has(route)) continue;
    const seoData = parseSeoSettings(row.seoSettings);
    const entity = { ...row, seoData };
    const metadata = metadataSnapshot(buildEntityMetadata('destination', entity), canonicalOrigin);
    items.push(auditSingleItem({
      key: `destination:${row.id}`,
      entityType: 'destination',
      entityId: row.id,
      title: row.title,
      slug: row.slug,
      route,
      status: row.status,
      metadata,
      seoData,
    }));
  }

  for (const row of visaServiceRows) {
    const seoData = parseSeoSettings(row.seoSettings);
    const entity = { ...row, seoData };
    const metadata = metadataSnapshot(buildEntityMetadata('visa', entity), canonicalOrigin);
    items.push(auditSingleItem({
      key: `visa:${row.id}`,
      entityType: 'visa',
      entityId: row.id,
      title: row.title,
      slug: row.slug,
      route: '/saudi-visa',
      status: row.isPublished ? 'published' : 'draft',
      metadata,
      seoData,
    }));
  }

  for (const row of visaProcessingRows) {
    const cleanSlug = String(row.slug || '').replace(/^\/+/, '');
    const route = cleanSlug.startsWith('visa-processing/') ? `/${cleanSlug}` : `/visa-processing/${cleanSlug}`;
    if (cmsRoutes.has(route)) continue;
    const seoData = parseSeoSettings(row.seoSettings);
    const entity = { ...row, seoData };
    const metadata = metadataSnapshot(buildEntityMetadata('visa_processing', entity), canonicalOrigin);
    items.push(auditSingleItem({
      key: `visa_processing:${row.id}`,
      entityType: 'visa_processing',
      entityId: row.id,
      title: row.title,
      slug: row.slug,
      route,
      status: row.status,
      metadata,
      seoData,
    }));
  }

  const appendDuplicateIssue = (field: 'title' | 'description' | 'canonical', code: string, label: string) => {
    const groups = new Map<string, SeoAuditItem[]>();
    for (const item of items) {
      // All visa cards share the /saudi-visa landing page by design.
      if (field === 'canonical' && item.entityType === 'visa') continue;
      const value = item.metadata[field].trim().toLowerCase();
      if (!value) continue;
      const group = groups.get(value) || [];
      group.push(item);
      groups.set(value, group);
    }
    for (const group of groups.values()) {
      if (group.length < 2) continue;
      const routes = group.map((entry) => entry.route).join(', ');
      for (const item of group) {
        item.issues.push({ code, severity: 'error', message: `${label} is duplicated across: ${routes}` });
        item.score = Math.max(0, item.score - 22);
      }
    }
  };

  appendDuplicateIssue('title', 'duplicate_title', 'Metadata title');
  appendDuplicateIssue('description', 'duplicate_description', 'Meta description');
  appendDuplicateIssue('canonical', 'duplicate_canonical', 'Canonical URL');

  return items.sort((a, b) => a.score - b.score || a.route.localeCompare(b.route));
}

function stripHtmlTags(input: unknown): string {
  return String(input || '')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/\s+/g, ' ')
    .trim();
}

function collectTextFromSections(rawSections: unknown): { text: string; existingFaqs: Array<{ question: string; answer: string }> } {
  let sections: any[] = [];
  if (Array.isArray(rawSections)) sections = rawSections;
  else if (typeof rawSections === 'string' && rawSections.trim()) {
    try {
      const parsed = JSON.parse(rawSections);
      if (Array.isArray(parsed)) sections = parsed;
    } catch {}
  }

  const textParts: string[] = [];
  const existingFaqs: Array<{ question: string; answer: string }> = [];

  const visit = (node: any) => {
    if (!node) return;
    if (typeof node === 'string') {
      const clean = stripHtmlTags(node);
      if (clean && !clean.startsWith('/') && !clean.startsWith('http')) textParts.push(clean);
      return;
    }
    if (Array.isArray(node)) {
      node.forEach(visit);
      return;
    }
    if (typeof node === 'object') {
      if (String(node.type || '').toUpperCase() === 'FAQ' && Array.isArray(node.data?.items)) {
        for (const item of node.data.items) {
          const q = stripHtmlTags(item?.question);
          const a = stripHtmlTags(item?.answer);
          if (q && a) existingFaqs.push({ question: q, answer: a });
        }
      }
      for (const [k, v] of Object.entries(node)) {
        if (['id', 'image', 'bgImage', 'posterUrl', 'videoUrl', 'logo', 'flagImage', 'icon'].includes(k)) continue;
        visit(v);
      }
    }
  };

  visit(sections);
  return { text: textParts.join(' '), existingFaqs };
}

async function loadEntityContentForSeo(entityType: SeoEntityType, rawId: number | string) {
  const id = toNumberId(rawId);
  let title = '';
  let slug = '/';
  let bodyText = '';
  let existingFaqs: Array<{ question: string; answer: string }> = [];
  let extraContext: Record<string, any> = {};

  if (entityType === 'page') {
    const [row] = await db.select().from(sitePages).where(eq(sitePages.id, id)).limit(1);
    if (!row) throw new Error('Page not found.');
    title = row.title;
    slug = row.slug || '/';
    const sec = collectTextFromSections(row.sections);
    existingFaqs = sec.existingFaqs;
    bodyText = [stripHtmlTags(row.bannerTitle), stripHtmlTags(row.bannerDescription), stripHtmlTags(row.richText), sec.text].filter(Boolean).join(' ');
  } else if (entityType === 'package') {
    const [row] = await db.select().from(packages).where(eq(packages.id, id)).limit(1);
    if (!row) throw new Error('Package not found.');
    title = row.title;
    slug = `/package/${row.slug}`;
    const detail = parseSeoSettings(row.detailPageData);
    const card = parseSeoSettings(row.cardData);
    if (Array.isArray(detail.faqs)) {
      existingFaqs = detail.faqs
        .map((f: any) => ({ question: stripHtmlTags(f?.question), answer: stripHtmlTags(f?.answer) }))
        .filter((f: any) => f.question && f.answer);
    }
    bodyText = [
      row.shortDescription, row.fullDescription, row.inclusions, row.destination, row.departureCity,
      stripHtmlTags(detail.importantBooking), JSON.stringify(detail.overview || ''), JSON.stringify(card.includes || ''),
    ].map(stripHtmlTags).filter(Boolean).join(' ');
    extraContext = { startingPrice: row.startingPrice, currency: row.currency || '£', durationDays: row.durationDays, type: row.type };
  } else if (entityType === 'blog') {
    const [row] = await db.select().from(blogPosts).where(eq(blogPosts.id, id)).limit(1);
    if (!row) throw new Error('Blog post not found.');
    title = row.title;
    slug = `/${row.slug || ''}`;
    const sec = collectTextFromSections(row.sections);
    const blogFaqsRaw: any = row.faqs;
    const blogFaqItems = Array.isArray(blogFaqsRaw) ? blogFaqsRaw : Array.isArray(blogFaqsRaw?.items) ? blogFaqsRaw.items : [];
    const fromBlogCol = blogFaqItems
      .map((f: any) => ({ question: stripHtmlTags(f?.question), answer: stripHtmlTags(f?.answer) }))
      .filter((f: any) => f.question && f.answer);
    existingFaqs = fromBlogCol.length > 0 ? fromBlogCol : sec.existingFaqs;
    bodyText = [stripHtmlTags(row.excerpt), stripHtmlTags(row.content), sec.text].filter(Boolean).join(' ');
  } else if (entityType === 'visa') {
    const [row] = await db.select().from(visaServices).where(eq(visaServices.id, id)).limit(1);
    if (!row) throw new Error('Visa service not found.');
    title = row.title;
    slug = '/saudi-visa';
    bodyText = [stripHtmlTags(row.shortDescription), stripHtmlTags(row.fullDescription), stripHtmlTags(row.requirements)].filter(Boolean).join(' ');
    extraContext = { processingTime: row.processingTime };
  } else if (entityType === 'destination') {
    const [row] = await db.select().from(destinations).where(eq(destinations.id, id)).limit(1);
    if (!row) throw new Error('Destination not found.');
    title = row.title;
    slug = `/destinations/${row.slug}`;
    bodyText = [stripHtmlTags(row.description), stripHtmlTags(row.sectionTitle)].filter(Boolean).join(' ');
  } else if (entityType === 'visa_processing') {
    const [row] = await db.select().from(visaProcessing).where(eq(visaProcessing.id, id)).limit(1);
    if (!row) throw new Error('Visa processing page not found.');
    title = row.title;
    slug = `/visa-processing/${String(row.slug || '').replace(/^\/+/, '')}`;
    const sec = collectTextFromSections(row.sections);
    existingFaqs = sec.existingFaqs;
    bodyText = [stripHtmlTags(row.bannerTitle), stripHtmlTags(row.bannerDescription), stripHtmlTags(row.richText), sec.text].filter(Boolean).join(' ');
  }

  return { title, slug, bodyText: bodyText.slice(0, 6000), existingFaqs, extraContext };
}

export async function extractEntityKeywordsAction(entityType: SeoEntityType, rawId: number | string) {
  await requireAdminSession();
  const { title, slug, bodyText } = await loadEntityContentForSeo(entityType, rawId);
  const apiKey = process.env.ANTHROPIC_API_KEY || process.env.CLAUDE_API_KEY;

  if (apiKey && bodyText) {
    try {
      const res = await fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': apiKey,
          'anthropic-version': '2023-06-01',
        },
        body: JSON.stringify({
          model: 'claude-3-5-haiku-20241022',
          max_tokens: 220,
          temperature: 0.3,
          messages: [{
            role: 'user',
            content: `Analyze this webpage content and extract 6 to 10 high-intent SEO keywords/keyphrases.\nReturn ONLY a raw JSON array of strings.\nPAGE TITLE: ${title}\nROUTE: ${slug}\nCONTENT:\n${bodyText.slice(0, 3500)}`,
          }],
        }),
      });
      if (res.ok) {
        const data = await res.json();
        const raw = String(data?.content?.[0]?.text || '').replace(/^```(?:json)?|```$/gi, '').trim();
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0) {
          return {
            success: true,
            keywords: Array.from(new Set(parsed.map((k: any) => String(k || '').trim()).filter(Boolean))).slice(0, 10),
          };
        }
      }
    } catch (err) {
      console.warn('extractEntityKeywordsAction AI fallback:', err);
    }
  }

  // Deterministic keyword extraction from actual page content
  const stopwords = new Set([
    'the', 'and', 'for', 'with', 'from', 'that', 'this', 'your', 'you', 'are', 'our', 'all', 'can', 'will',
    'have', 'has', 'not', 'but', 'they', 'their', 'about', 'more', 'into', 'when', 'what', 'how', 'who',
    'which', 'where', 'also', 'been', 'being', 'through', 'each', 'make', 'made', 'most', 'very', 'just',
    'over', 'such', 'than', 'then', 'them', 'these', 'those', 'only', 'other', 'some', 'well', 'available',
    'details', 'page', 'click', 'here', 'new', 'clear', 'guidance', 'support', 'process',
  ]);

  const words = `${title} ${bodyText}`
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 3 && !stopwords.has(w) && !/^\d+$/.test(w));

  const bigramCounts = new Map<string, number>();
  for (let i = 0; i < words.length - 1; i++) {
    const pair = `${words[i]} ${words[i + 1]}`;
    bigramCounts.set(pair, (bigramCounts.get(pair) || 0) + 1);
  }

  const topBigrams = Array.from(bigramCounts.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 7)
    .map(([phrase]) => phrase.replace(/\b\w/g, (c) => c.toUpperCase()));

  const keywords = Array.from(new Set([title.trim(), ...topBigrams, 'British Hajj Travel UK'].filter(Boolean))).slice(0, 8);
  return { success: true, keywords, usedFallback: true };
}

export async function generateOrFetchEntityFaqsAction(entityType: SeoEntityType, rawId: number | string) {
  await requireAdminSession();
  const { title, slug, bodyText, existingFaqs, extraContext } = await loadEntityContentForSeo(entityType, rawId);

  if (existingFaqs.length > 0) {
    const formattedFaqs = existingFaqs.map((f) => `Q: ${f.question}\nA: ${f.answer}`).join('\n\n');
    return {
      success: true,
      source: 'existing' as const,
      faqs: existingFaqs,
      formattedFaqs,
    };
  }

  const apiKey = process.env.ANTHROPIC_API_KEY || process.env.CLAUDE_API_KEY;
  if (apiKey && bodyText) {
    try {
      const res = await fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': apiKey,
          'anthropic-version': '2023-06-01',
        },
        body: JSON.stringify({
          model: 'claude-3-5-haiku-20241022',
          max_tokens: 700,
          temperature: 0.4,
          messages: [{
            role: 'user',
            content: `Generate at least 5 Answer Engine Optimization (AEO) FAQ pairs based strictly on this page's actual content.\nReturn ONLY raw JSON: { "faqs": [{ "question": "...", "answer": "..." }] }\nEach answer should be 30-55 words, factual, and directly answer the question.\nPAGE TITLE: ${title}\nROUTE: ${slug}\nCONTENT:\n${bodyText.slice(0, 4000)}`,
          }],
        }),
      });
      if (res.ok) {
        const data = await res.json();
        const raw = String(data?.content?.[0]?.text || '').replace(/^```(?:json)?|```$/gi, '').trim();
        const parsed = JSON.parse(raw);
        const list = Array.isArray(parsed?.faqs) ? parsed.faqs : Array.isArray(parsed) ? parsed : [];
        const cleanList = list
          .map((f: any) => ({ question: stripHtmlTags(f?.question), answer: stripHtmlTags(f?.answer) }))
          .filter((f: any) => f.question && f.answer);
        if (cleanList.length >= 5) {
          return {
            success: true,
            source: 'generated' as const,
            faqs: cleanList,
            formattedFaqs: cleanList.map((f: any) => `Q: ${f.question}\nA: ${f.answer}`).join('\n\n'),
          };
        }
      }
    } catch (err) {
      console.warn('generateOrFetchEntityFaqsAction AI fallback:', err);
    }
  }

  // Content-aware fallback generating at least 5 FAQs from the page's real content
  const snippet = bodyText.slice(0, 220).trim();
  const priceAnswer = extraContext.startingPrice
    ? `Prices for ${title} start from ${extraContext.currency || '£'}${extraContext.startingPrice} per person depending on room occupancy and travel dates. Contact British Hajj Travel UK for an exact quotation.`
    : `Pricing for ${title} depends on your preferred travel dates, departure airport, and accommodation options. Contact British Hajj Travel UK for a transparent, itemized quote.`;

  const fallbackFaqs = [
    {
      question: `What does ${title} at British Hajj Travel UK cover?`,
      answer: snippet ? `${snippet}${bodyText.length > 220 ? '...' : ''}` : `${title} provides dedicated UK pilgrimage and travel arrangements, verified documentation support, and customer guidance from British Hajj Travel UK.`,
    },
    {
      question: `How much does ${title} cost?`,
      answer: priceAnswer,
    },
    {
      question: `How can UK travellers book or enquire about ${title}?`,
      answer: `You can submit an online enquiry directly on the ${title} page (${slug}), request a callback from our UK advisors, or contact our Preston office for tailored assistance.`,
    },
    {
      question: `What documents are required for ${title}?`,
      answer: extraContext.processingTime
        ? `Applicants typically need a valid passport with at least 6 months validity, passport photos, and UK residency proof. Standard processing takes ${extraContext.processingTime}.`
        : `UK travellers need a valid passport with at least 6 months validity, recent passport-sized photographs, and any required Saudi visa or vaccination records.`,
    },
    {
      question: `Why choose British Hajj Travel UK for ${title}?`,
      answer: `Established in the UK since 2001, British Hajj Travel UK offers over 25 years of experience, transparent booking support, and dedicated assistance throughout your journey.`,
    },
  ];

  return {
    success: true,
    source: 'generated' as const,
    usedFallback: true,
    faqs: fallbackFaqs,
    formattedFaqs: fallbackFaqs.map((f) => `Q: ${f.question}\nA: ${f.answer}`).join('\n\n'),
  };
}
