'use server';

import { runtimeInfo, runtimeError, runtimeWarn } from '@/lib/runtimeDiagnostics';

import { requireAdmin } from '@/lib/requireAdmin';
import { validateSeoText } from '@/lib/seoLimits';
import { validateCanonicalOverride } from '@/lib/seoMetadata';
import { SITE_FAVICON_PATH } from '@/lib/siteFavicon';

import { db } from '@/db';
import { sitePages, siteSettings } from '@/db/schema';
import { and, eq, isNull } from 'drizzle-orm';
import { revalidatePath, updateTag, unstable_cache } from 'next/cache';
import { getEditableEmailTemplateHtml, getSharedEmailTemplateHtml, hasRequiredEmailTemplateTokens } from '@/lib/emailTemplate';
import { logAdminActivityAction } from '@/actions/activityActions';
import { dedupeRecipientChannels, hasInvalidEmailRecipient, normalizeEmailRecipients } from '@/lib/emailRecipients';
import { normalizeFormRoutingRules } from '@/lib/formEmailRules';
import { mergeFormEmailTemplates, validateFormEmailTemplates } from '@/lib/formEmailTemplates';
import {
  getSeoIntelligenceMemoryCache,
  setSeoIntelligenceMemoryCache,
} from '@/lib/seoIntelligenceCache';

// Cached reads go stale after this long (seconds) and refetch in the background.
// Saves from the admin also bust these instantly via updateTag(), so content
// updates show up right away - this just avoids hitting the DB (a full network
// round trip) on every single page load, which is what was making the header
// and footer render before the actual page content.
const CONTENT_CACHE_SECONDS = 3600;

function safeJsonParse<T>(jsonStr: any, fallback: T): T {
  if (!jsonStr || typeof jsonStr !== 'string') return fallback;
  try {
    return JSON.parse(jsonStr) as T;
  } catch (err) {
    console.warn('safeJsonParse fallback applied:', err);
    return fallback;
  }
}

export async function getPagesList() {
  await requireAdmin(['admin', 'content_editor', 'seo_manager']);

  try {
    let pages = await db.select().from(sitePages).where(isNull(sitePages.guideCategory));

    // Apply stored reordering sequence if available
    try {
      const orderSetting = await db.select().from(siteSettings).where(eq(siteSettings.key, 'ordered_pages')).limit(1);
      const orderIds: number[] = orderSetting && orderSetting.length > 0 ? safeJsonParse(orderSetting[0].value, []) : [];

      if (orderIds && orderIds.length > 0) {
        const orderMap = new Map(orderIds.map((id, index) => [id, index]));
        pages.sort((a, b) => {
          const orderA = orderMap.has(a.id) ? (orderMap.get(a.id) as number) : 999;
          const orderB = orderMap.has(b.id) ? (orderMap.get(b.id) as number) : 999;
          return orderA - orderB;
        });
      }
    } catch (orderErr) {
      console.warn('Page order sorting failed:', orderErr);
    }

    return pages;
  } catch (err) {
    console.error('getPagesList DB query failed:', err);
    throw new Error('Failed to fetch pages from database');
  }
}

export type GuideCategory = 'hajj' | 'umrah';

export async function getGuidesList(category?: GuideCategory, includeDrafts = false) {
  if (includeDrafts) await requireAdmin();

  try {
    const filters = [];
    if (category) filters.push(eq(sitePages.guideCategory, category));
    if (!includeDrafts) filters.push(eq(sitePages.status, 'published'));
    const guides = filters.length > 0
      ? await db.select().from(sitePages).where(and(...filters))
      : await db.select().from(sitePages);
    const orderSettingKey = category ? `ordered_guides_${category}` : '';
    let orderedIds: number[] = [];
    if (orderSettingKey) {
      const orderSetting = await db.select().from(siteSettings).where(eq(siteSettings.key, orderSettingKey)).limit(1);
      orderedIds = orderSetting.length > 0 ? safeJsonParse<number[]>(orderSetting[0].value, []) : [];
    }
    const orderMap = new Map(orderedIds.map((id, index) => [id, index]));
    guides.sort((a, b) => {
      const orderA = orderMap.get(a.id) ?? Number.MAX_SAFE_INTEGER;
      const orderB = orderMap.get(b.id) ?? Number.MAX_SAFE_INTEGER;
      return orderA - orderB || a.id - b.id;
    });

    return guides.map((guide) => ({
      ...guide,
      guideCard: safeJsonParse(guide.guideCardData, {}),
    }));
  } catch (err) {
    console.error('getGuidesList DB query failed:', err);
    throw new Error('Failed to fetch guides from database');
  }

}

export async function reorderGuidesAction(category: GuideCategory, guideIds: number[]) {
  await requireAdmin(['admin', 'content_editor', 'seo_manager']);

  try {
    const guides = await db
      .select({ id: sitePages.id })
      .from(sitePages)
      .where(eq(sitePages.guideCategory, category));
    const validIds = new Set(guides.map((guide) => guide.id));
    const orderedIds = Array.from(new Set(guideIds.filter((id) => validIds.has(id))));
    guides.forEach((guide) => {
      if (!orderedIds.includes(guide.id)) orderedIds.push(guide.id);
    });

    await db.insert(siteSettings)
      .values({
        key: `ordered_guides_${category}`,
        value: JSON.stringify(orderedIds),
      })
      .onDuplicateKeyUpdate({
        set: { value: JSON.stringify(orderedIds), updatedAt: new Date() },
      });

    revalidatePath('/admin/guides');
    updateTag('pages');
    return { success: true };
  } catch (err) {
    console.error('reorderGuidesAction failed:', err);
    return { success: false, error: 'Failed to save guide order.' };
  }
}

export async function getPageById(id: number) {
  await requireAdmin(['admin', 'content_editor', 'seo_manager']);

  try {
    const pages = await db.select().from(sitePages).where(eq(sitePages.id, id)).limit(1);
    if (pages && pages.length > 0) {
      const p = pages[0];
      const seoData = p.seoSettings ? safeJsonParse(p.seoSettings, null) : null;
      return { ...p, seoData };
    }
  } catch (err) {
    console.error('getPageById DB query failed:', err);
  }
  return null;
}

async function fetchPageBySlugFromDb(slug: string) {
  const pages = await db
    .select({
      id: sitePages.id,
      title: sitePages.title,
      slug: sitePages.slug,
      status: sitePages.status,
      bannerBgImage: sitePages.bannerBgImage,
      bannerPosition: sitePages.bannerPosition,
      bannerSize: sitePages.bannerSize,
      bannerTitle: sitePages.bannerTitle,
      bannerDescription: sitePages.bannerDescription,
      sections: sitePages.sections,
      richText: sitePages.richText,
      metaTitle: sitePages.metaTitle,
      metaDescription: sitePages.metaDescription,
      seoSettings: sitePages.seoSettings,
    })
    .from(sitePages)
    .where(and(eq(sitePages.slug, slug), eq(sitePages.status, 'published')))
    .limit(1);

  if (pages && pages.length > 0) {
    const p = pages[0];

    const storedSeo: any = p.seoSettings ? safeJsonParse<any>(p.seoSettings, {}) : {};
    let legacySeo: any = {};
    try {
      const legacy = await db
        .select({ value: siteSettings.value })
        .from(siteSettings)
        .where(eq(siteSettings.key, `page_seo_${p.id}`))
        .limit(1);
      legacySeo = legacy[0]?.value ? safeJsonParse(legacy[0].value, {}) : {};
    } catch {
      legacySeo = {};
    }

    const seoData = {
      ...legacySeo,
      ...storedSeo,
      metaTitle: p.metaTitle || storedSeo?.metaTitle || legacySeo?.metaTitle || undefined,
      metaDescription: p.metaDescription || storedSeo?.metaDescription || legacySeo?.metaDescription || undefined,
    };

    // Remove staff-only email recipient/template configuration from public page payloads.
    let publicSections = p.sections;
    if (publicSections) {
      try {
        const parsed = JSON.parse(publicSections);
        if (Array.isArray(parsed)) {
          publicSections = JSON.stringify(parsed.map((section: any) => ({
            ...section,
            data: section?.type === 'Custom Layout Builder' ? {
              ...(section.data || {}),
              blocks: (Array.isArray(section.data?.blocks) ? section.data.blocks : []).map((block: any) => {
                const { emailTemplates, ...publicBlock } = block;
                return publicBlock;
              }),
            } : section.data,
          })));
        }
      } catch { publicSections = '[]'; /* do not expose unsanitized editor-only data */ }
    }
    return {
      ...p,
      sections: publicSections,
      seoData,
    };
  }

  return null;
}

export async function getPageBySlug(slug: string) {
  try {
    // The Flights CMS page was renamed from /cheap-flights-air-tickets to
    // /flights. Avoid retaining a cached null result after a direct SQL import
    // or a slug change performed outside of the CMS editor.
    // This is deliberately limited to /flights; other pages stay cached.
    if (slug === '/flights') {
      return await fetchPageBySlugFromDb(slug);
    }

    const getCachedPage = unstable_cache(
      () => fetchPageBySlugFromDb(slug),
      ['page-by-slug', slug],
      { tags: ['pages', `page-slug-${slug}`], revalidate: CONTENT_CACHE_SECONDS }
    );
    return await getCachedPage();
  } catch (err) {
    // A DB outage is not a missing CMS page. Propagate the error so a
    // transient connection failure cannot produce an incorrect HTTP 404.
    console.error('getPageBySlug DB query failed:', err);
    throw err;
  }
}

export async function savePageAction(formData: FormData) {
  await requireAdmin(['admin', 'content_editor', 'seo_manager']);

  const id = formData.get('id') ? Number(formData.get('id')) : null;
  const title = String(formData.get('title') || 'Untitled Page');
  const rawSlug = String(formData.get('slug') || '/').trim();
  const slug = rawSlug.startsWith('/') ? rawSlug : `/${rawSlug}`;
  const status = (String(formData.get('status')) === 'draft' ? 'draft' : 'published') as 'published' | 'draft';
  const showInMenu = formData.get('showInMenu') === 'on' || formData.get('showInMenu') === 'true';
  const parentPage = formData.get('parentPage') ? String(formData.get('parentPage')) : null;
  const guideCategoryValue = String(formData.get('guideCategory') || '').toLowerCase();
  const guideCategory = guideCategoryValue === 'hajj' || guideCategoryValue === 'umrah' ? guideCategoryValue : null;
  const guideCardData = formData.get('guideCardData') ? String(formData.get('guideCardData')) : null;
  const sections = formData.get('sections') ? String(formData.get('sections')) : null;
  const richText = formData.get('richText') ? String(formData.get('richText')) : null;
  const metaTitle = formData.get('metaTitle') ? String(formData.get('metaTitle')) : null;
  const metaDescription = formData.get('metaDescription') ? String(formData.get('metaDescription')) : null;

  const bannerBgImage = formData.get('bannerBgImage') ? String(formData.get('bannerBgImage')) : null;
  const bannerPosition = formData.get('bannerPosition') ? String(formData.get('bannerPosition')) : 'center center';
  const bannerSize = formData.get('bannerSize') ? String(formData.get('bannerSize')) : 'cover';
  const bannerTitle = formData.get('bannerTitle') as string;
  const bannerDescription = formData.get('bannerDescription') as string;
  const seoSettings = formData.get('seoSettings') as string;

  try {
    if (slug.length > 128) {
      return { success: false, error: 'The page slug must be 128 characters or fewer.' };
    }

    let parsedSeoSettings = null;
    if (seoSettings) {
      try {
        parsedSeoSettings = JSON.parse(seoSettings);
      } catch {
        return { success: false, error: 'The SEO settings contain invalid JSON. Please reload the editor and try again.' };
      }
    }

    const metaError = validateCanonicalOverride(parsedSeoSettings?.canonicalUrl);
    if (metaError) return { success: false, error: metaError };

    const duplicate = await db
      .select({ id: sitePages.id, title: sitePages.title })
      .from(sitePages)
      .where(eq(sitePages.slug, slug))
      .limit(1);

    if (duplicate.length > 0 && duplicate[0].id !== id) {
      return {
        success: false,
        error: `A page already exists with the slug "${slug}" ("${duplicate[0].title}"). Choose a different slug before saving.`,
      };
    }

    let savedId = id;
    if (id) {
      await db.update(sitePages).set({
        title,
        slug,
        status,
        showInMenu,
        parentPage: parentPage || null,
        guideCategory,
        guideCardData,
        bannerBgImage,
        bannerPosition,
        bannerSize,
        bannerTitle,
        bannerDescription,
        sections: sections || null,
        richText: richText || null,
        metaTitle: metaTitle || null,
        metaDescription: metaDescription || null,
        seoSettings: parsedSeoSettings,
        updatedAt: new Date(),
      }).where(eq(sitePages.id, id));
    } else {
      const inserted = await db.insert(sitePages).values({
        title,
        slug,
        status,
        showInMenu,
        parentPage: parentPage || null,
        guideCategory,
        guideCardData,
        bannerBgImage,
        bannerPosition,
        bannerSize,
        bannerTitle,
        bannerDescription,
        sections: sections || null,
        richText: richText || null,
        metaTitle: metaTitle || null,
        metaDescription: metaDescription || null,
        seoSettings: parsedSeoSettings,
      }).$returningId();
      if (inserted && inserted.length > 0) {
        savedId = inserted[0].id;
      }
    }

    // Synchronize nav_items if slug or title changed
    try {
      const navRes = await db.select().from(siteSettings).where(eq(siteSettings.key, 'nav_items')).limit(1);
      if (navRes && navRes.length > 0) {
        let navItems = safeJsonParse(navRes[0].value, []);
        let updatedNav = false;
        const syncItem = (item: any) => {
          if ((savedId && String(item.id) === String(savedId)) || item.label === title || item.url === slug) {
            item.url = slug;
            item.label = title;
            updatedNav = true;
          }
          if (item.children && Array.isArray(item.children)) {
            item.children.forEach(syncItem);
          }
        };
        navItems.forEach(syncItem);
        if (updatedNav) {
          await db.update(siteSettings).set({ value: JSON.stringify(navItems), updatedAt: new Date() }).where(eq(siteSettings.key, 'nav_items'));
        }
      }
    } catch (e) {
      console.error('Failed to sync nav_items on savePageAction:', e);
    }

    // Log Activity
    await logAdminActivityAction({
      type: 'pages',
      action: id ? 'Updated CMS Page' : 'Created CMS Page',
      details: `Page "${title}" (${slug}) - Status: ${status}`,
    });

    revalidatePath('/admin/pages');
    revalidatePath('/admin/guides');
    revalidatePath(slug);
    revalidatePath('/', 'layout');
    updateTag('pages');
    updateTag(`page-slug-${slug}`);
    return { success: true, pageId: savedId, error: undefined };
  } catch (err: any) {
    console.error('savePageAction DB query failed:', err);
    if (err?.code === 'ER_DUP_ENTRY' || String(err?.message || '').includes('Duplicate entry')) {
      return {
        success: false,
        error: `A page already exists with the slug "${slug}". Choose a different slug before saving.`,
      };
    }
    return { success: false, error: err.message || 'Failed to save page' };
  }
}

export async function saveGuideAction(formData: FormData) {
  await requireAdmin(['admin', 'content_editor', 'seo_manager']);

  const id = formData.get('id') ? Number(formData.get('id')) : null;
  const title = String(formData.get('title') || '').trim();
  const rawSlug = String(formData.get('slug') || '').trim();
  const slug = rawSlug.startsWith('/') ? rawSlug : `/${rawSlug}`;
  const categoryValue = String(formData.get('guideCategory') || '').toLowerCase();
  const guideCategory = categoryValue === 'hajj' || categoryValue === 'umrah' ? categoryValue : null;
  const status = String(formData.get('status')) === 'draft' ? 'draft' : 'published';
  const guideCardData = String(formData.get('guideCardData') || '{}');
  const sections = String(formData.get('sections') || '[]');
  const metaDescription = String(formData.get('metaDescription') || '').trim();

  if (!title) return { success: false, error: 'Guide title is required.' };
  const guideSeoError = validateSeoText({ metaDescription });
  if (guideSeoError) return { success: false, error: guideSeoError };
  if (!guideCategory) return { success: false, error: 'Select Hajj or Umrah as the guide category.' };
  if (!rawSlug || slug === '/') return { success: false, error: 'Guide slug is required.' };
  if (slug.length > 128) return { success: false, error: 'The guide slug must be 128 characters or fewer.' };

  try {
    const duplicate = await db.select({ id: sitePages.id, title: sitePages.title }).from(sitePages).where(eq(sitePages.slug, slug)).limit(1);
    if (duplicate.length > 0 && duplicate[0].id !== id) {
      return { success: false, error: `A page already exists with the slug "${slug}" ("${duplicate[0].title}").` };
    }

    const values = {
      title,
      slug,
      status: status as 'published' | 'draft',
      guideCategory,
      guideCardData,
      sections,
      richText: null,
      metaTitle: title.length <= 60 ? title : `${title.slice(0, 59).trimEnd()}…`,
      metaDescription: metaDescription || null,
      showInMenu: false,
      updatedAt: new Date(),
    };

    let savedId = id;
    if (id) {
      await db.update(sitePages).set(values).where(eq(sitePages.id, id));
    } else {
      const inserted = await db.insert(sitePages).values(values).$returningId();
      savedId = inserted[0]?.id || null;
    }

    await logAdminActivityAction({
      type: 'pages',
      action: id ? 'Updated Guide' : 'Created Guide',
      details: `Guide "${title}" (${slug}) - Category: ${guideCategory}`,
    });
    revalidatePath('/admin/guides');
    revalidatePath(slug);
    updateTag('pages');
    updateTag(`page-slug-${slug}`);
    return { success: true, pageId: savedId };
  } catch (err: any) {
    console.error('saveGuideAction DB query failed:', err);
    return { success: false, error: err?.message || 'Failed to save guide.' };
  }
}

export async function getDefaultNavItems() {
  return [
    {
      id: '1',
      label: 'About Us',
      url: '/about-umrah',
      level: 1,
      children: [
        { id: '2-1', label: 'Licenses', url: '/about-umrah#licenses', level: 2 },
      ],
    },
    { id: '2', label: 'Umrah Packages', url: '/umrah-packages', level: 1, children: [] },
    { id: '3', label: 'Hajj Packages', url: '/hajj-packages', level: 1, children: [] },
    { id: '4', label: 'Saudi Visa', url: '/saudi-visa', level: 1, children: [] },
    { id: '5', label: 'Flights', url: '/flights', level: 1, children: [] },
    { id: 'hotels-directory', label: 'Hotels', url: '/hotels', level: 1, children: [] },
    { id: '6', label: 'Contact', url: '/contact', level: 1, children: [] },
  ];
}

async function fetchNavItemsFromDb() {
  const res = await db.select().from(siteSettings).where(eq(siteSettings.key, 'nav_items')).limit(1);
  if (res && res.length > 0) {
    const navItems = safeJsonParse(res[0].value, []);
    return Array.isArray(navItems) ? navItems : [];
  }
  return [];
}

export async function getNavItems() {
  try {
    const getCachedNavItems = unstable_cache(
      fetchNavItemsFromDb,
      ['nav-items'],
      { tags: ['nav-items'], revalidate: CONTENT_CACHE_SECONDS }
    );
    return await getCachedNavItems();
  } catch (err) {
    console.error('getNavItems DB query failed:', err);
  }
  return [];
}

// The site layout invokes this on every visitor request.  It must stay read-only
// and cached rather than selecting all page records and writing a missing gallery
// row as a side effect of page rendering.
async function fetchGalleryNavItemsFromDb() {
  const pages = await db.select({
    id: sitePages.id,
    title: sitePages.title,
    slug: sitePages.slug,
    status: sitePages.status,
    sections: sitePages.sections,
  }).from(sitePages).where(eq(sitePages.status, 'published'));
  return pages
    .filter(page => page.slug !== '/gallery' &&
      safeJsonParse<any[]>(page.sections, []).some(section => section?.type === 'Gallery'))
    .map(page => ({ id: `gallery-${page.id}`, label: page.title, url: page.slug, level: 2, children: [] }));
}

export async function getGalleryNavItems() {
  try {
    return await unstable_cache(fetchGalleryNavItemsFromDb, ['gallery-nav-items'], {
      tags: ['pages', 'gallery-nav-items'],
      revalidate: CONTENT_CACHE_SECONDS,
    })();
  } catch (error) {
    console.error('getGalleryNavItems DB query failed:', error);
    return [];
  }
}

function validateNavigationTree(items: unknown): string | null {
  if (!Array.isArray(items) || items.length > 100) return 'Navigation must contain at most 100 top-level items.';
  const seen = new Set<string>();
  let total = 0;
  const check = (entries: unknown[], depth: number): string | null => {
    if (depth > 3 || entries.length > 100) return 'Navigation supports at most three levels and 100 items per level.';
    for (const entry of entries) {
      if (!entry || typeof entry !== 'object' || Array.isArray(entry)) return 'Invalid navigation item.';
      const item = entry as Record<string, any>;
      const id = String(item.id ?? '');
      const label = typeof item.label === 'string' ? item.label.trim() : '';
      const url = typeof item.url === 'string' ? item.url.trim() : '';
      if (!id || id.length > 128 || seen.has(id)) return 'Navigation IDs must be unique and under 129 characters.';
      if (!label || label.length > 180) return 'Each navigation item needs a label up to 180 characters.';
      if (url.length > 2048 || (url && !/^(\/|#|https?:\/\/|mailto:|tel:)/i.test(url)) || /^\/\//.test(url) || /[\x00-\x1f]/.test(url)) {
        return `Invalid navigation URL for \"${label}\".`;
      }
      seen.add(id);
      if (++total > 300) return 'Maximum of 300 navigation items exceeded.';
      if (item.children !== undefined && item.children !== null) {
        if (!Array.isArray(item.children)) return 'Navigation children must be an array.';
        if (item.children.length > 0 && depth === 3) return 'Navigation cannot exceed three levels.';
        const error = check(item.children, depth + 1);
        if (error) return error;
      }
    }
    return null;
  };
  return check(items, 1);
}

export async function saveNavItemsAction(navItems: any[]) {
  await requireAdmin(['admin']);
  const error = validateNavigationTree(navItems);
  if (error) return { success: false, error };
  try {
    const existing = await db.select().from(siteSettings).where(eq(siteSettings.key, 'nav_items')).limit(1);
    if (existing && existing.length > 0) {
      await db.update(siteSettings).set({ value: JSON.stringify(navItems), updatedAt: new Date() }).where(eq(siteSettings.key, 'nav_items'));
    } else {
      await db.insert(siteSettings).values({ key: 'nav_items', value: JSON.stringify(navItems) });
    }
    // Log Activity
    await logAdminActivityAction({
      type: 'menus',
      action: 'Updated Navigation Menus',
      details: `Header navigation menu saved (${navItems.length} top-level items)`,
    });

    revalidatePath('/', 'layout');
    updateTag('nav-items');
    return { success: true };
  } catch (err: any) {
    console.error('saveNavItemsAction DB query failed:', err);
    return { success: false, error: err.message };
  }
}

export async function getDefaultFooterData() {
  return {
    logo: '/img/logo-footer.png',
    tagline: 'A licensed British agency dedicated to Hajj & Umrah travel — trusted, certified, and built for pilgrims.',
    socialLinks: [
      { name: 'Facebook', url: 'https://www.facebook.com/britishhajjtravel', icon: '/img/fb.svg', openInNewTab: true },
      { name: 'Instagram', url: 'https://www.instagram.com/britishhajjtravel/', icon: '/img/insta.svg', openInNewTab: true },
      { name: 'LinkedIn', url: 'https://ca.linkedin.com/company/britishhajjtravel', icon: '/img/in.svg', openInNewTab: true },
      { name: 'TikTok', url: 'https://www.tiktok.com/@britishhajjtravel', icon: '/img/tik.svg', openInNewTab: true },
      { name: 'X (Twitter)', url: 'https://twitter.com/britishhajjtravel', icon: '/img/x.svg', openInNewTab: true },
      { name: 'Pinterest', url: 'https://pinterest.com/britishhajjtravel', icon: '/img/pinterest.svg', openInNewTab: true },
    ],
    trustBadges: [
      { name: 'ACTA', icon: '/img/acta.svg' },
      { name: 'ATAC', icon: '/img/atac.svg' },
      { name: 'TICO', icon: '/img/tico.svg' },
      { name: 'IATA', icon: '/img/iata.svg' },
      { name: 'ASTA', icon: '/img/asta.svg' },
    ],
    servicesTitle: 'SERVICES',
    servicesLinks: [
      { label: 'Umrah Packages', url: '/umrah-packages' },
      { label: 'Hajj Packages', url: '/hajj-packages' },
      { label: 'Airline Tickets', url: '/flights' },
      { label: 'Saudi Visa Services', url: '/saudi-visa' },
    ],
    sitemapTitle: 'SITEMAP',
    sitemapLinks: [
      { label: 'About Us', url: '/about-umrah' },
      { label: 'Packages', url: '/umrah-packages' },
      { label: 'Contact', url: '/contact' },
      { label: 'Terms of Use', url: '#' },
    ],
    supportTitle: '24/7 CUSTOMER SUPPORT',
    supportItems: [
      { text: '24/7 customer support', url: '', openInNewTab: false },
      { text: '+44 795 7197 390', url: 'tel:+447957197390', openInNewTab: false },
      { text: '+44 177 2252 996', url: 'tel:+441772252996', openInNewTab: false },
      { text: '+44 177 2252 996', url: 'tel:+441772252996', openInNewTab: false },
      { text: 'saudivisa@britishhajjtravel.com', url: 'mailto:saudivisa@britishhajjtravel.com', openInNewTab: false },
      { text: 'Mon–Sat, 9am – 7pm EST', url: '', openInNewTab: false },
    ],
    copyrightText: '© 2026 British Haj Travel LTD. All Rights Reserved.',
    developerText: 'Design & Developed by DKS',
    developerUrl: 'https://www.dks.com.pk',
  };
}

let footerMemoryCache: any = null;

async function fetchFooterDataFromDb() {
  const res = await db.select().from(siteSettings).where(eq(siteSettings.key, 'footer_settings')).limit(1);
  if (res && res.length > 0) {
    return safeJsonParse(res[0].value, footerMemoryCache || {});
  }
  return footerMemoryCache || {};
}

export async function getFooterData() {
  try {
    const getCachedFooterData = unstable_cache(
      fetchFooterDataFromDb,
      ['footer-data'],
      { tags: ['footer-data'], revalidate: CONTENT_CACHE_SECONDS }
    );
    return await getCachedFooterData();
  } catch (err) {
    console.error('getFooterData DB query failed:', err);
  }
  return footerMemoryCache || {};
}

export async function saveFooterSettingsAction(footerData: any) {
  await requireAdmin(['admin']);

  try {
    footerMemoryCache = footerData;
    const existing = await db.select().from(siteSettings).where(eq(siteSettings.key, 'footer_settings')).limit(1);
    if (existing && existing.length > 0) {
      await db.update(siteSettings).set({ value: JSON.stringify(footerData), updatedAt: new Date() }).where(eq(siteSettings.key, 'footer_settings'));
    } else {
      await db.insert(siteSettings).values({ key: 'footer_settings', value: JSON.stringify(footerData) });
    }
    // Log Activity
    await logAdminActivityAction({
      type: 'settings',
      action: 'Updated Footer Settings',
      details: 'Footer configuration and columns updated',
    });

    revalidatePath('/', 'layout');
    updateTag('footer-data');
    return { success: true };
  } catch (err: any) {
    console.error('saveFooterSettingsAction DB write failed:', err);
    footerMemoryCache = null;
    return { success: false, error: 'Database write failed. Settings were not saved; check backend logs and retry.' };
  }
}

export async function deletePageAction(id: number) {
  await requireAdmin(['admin', 'content_editor', 'seo_manager']);

  try {
    const pages = await db.select().from(sitePages).where(eq(sitePages.id, id)).limit(1);
    if (pages && pages.length > 0) {
      if (pages[0].guideCategory) {
        return { success: false, error: 'Guide pages can only be deleted from Admin Guides.' };
      }
      const pageTitle = pages[0].title || `ID #${id}`;
      await db.delete(sitePages).where(eq(sitePages.id, id));

      // Log Activity
      await logAdminActivityAction({
        type: 'pages',
        action: 'Deleted CMS Page',
        details: `Removed page: "${pageTitle}" (${pages[0].slug})`,
      });

      revalidatePath('/admin/pages');
      revalidatePath('/', 'layout');
    }

    return { success: true };
  } catch (err: any) {
    console.error('deletePageAction DB query failed:', err);
    return { success: false, error: err.message || 'Failed to delete page' };
  }
}

export async function deleteGuideAction(id: number) {
  await requireAdmin(['admin', 'content_editor', 'seo_manager']);

  try {
    const guides = await db
      .select()
      .from(sitePages)
      .where(and(eq(sitePages.id, id), isNull(sitePages.guideCategory)))
      .limit(1);
    if (guides.length > 0) {
      return { success: false, error: 'This record is not a categorized guide.' };
    }

    const pages = await db.select().from(sitePages).where(eq(sitePages.id, id)).limit(1);
    if (pages.length === 0 || !pages[0].guideCategory) {
      return { success: false, error: 'Guide not found.' };
    }

    await db.delete(sitePages).where(eq(sitePages.id, id));
    await logAdminActivityAction({
      type: 'pages',
      action: 'Deleted Guide',
      details: `Removed guide: "${pages[0].title}" (${pages[0].slug})`,
    });
    revalidatePath('/admin/guides');
    revalidatePath('/', 'layout');
    updateTag('pages');
    updateTag(`page-slug-${pages[0].slug}`);
    return { success: true };
  } catch (err: any) {
    console.error('deleteGuideAction DB query failed:', err);
    return { success: false, error: err.message || 'Failed to delete guide' };
  }
}

export async function moveGuideToPagesAction(id: number) {
  await requireAdmin(['admin', 'content_editor', 'seo_manager']);

  try {
    const pages = await db.select().from(sitePages).where(eq(sitePages.id, id)).limit(1);
    const page = pages[0];
    if (!page || !page.guideCategory) {
      return { success: false, error: 'Guide not found.' };
    }

    await db.update(sitePages).set({
      guideCategory: null,
      guideCardData: null,
      updatedAt: new Date(),
    }).where(eq(sitePages.id, id));

    await logAdminActivityAction({
      type: 'pages',
      action: 'Moved Guide to Pages',
      details: `Moved "${page.title}" (${page.slug}) from Guides to Pages.`,
    });

    revalidatePath('/admin/guides');
    revalidatePath('/admin/pages');
    revalidatePath(page.slug);
    revalidatePath('/', 'layout');
    updateTag('pages');
    updateTag(`page-slug-${page.slug}`);
    return { success: true };
  } catch (err: any) {
    console.error('moveGuideToPagesAction failed:', err);
    return { success: false, error: err?.message || 'Failed to move guide to Pages.' };
  }
}

export async function updateGuideStatusAction(id: number, status: 'published' | 'draft') {
  await requireAdmin(['admin', 'content_editor', 'seo_manager']);

  try {
    const previousEntry = (await db.select().from(sitePages).where(eq(sitePages.id, id)).limit(1))[0];
    if (!previousEntry || !previousEntry.guideCategory) {
      return { success: false, error: 'Guide not found.' };
    }

    await db.update(sitePages).set({ status, updatedAt: new Date() }).where(eq(sitePages.id, id));
    const updatedGuide = { ...previousEntry, status, updatedAt: new Date() };
    await logAdminActivityAction({
      type: 'pages',
      action: status === 'published' ? 'Published Guide' : 'Unpublished Guide',
      details: `${status === 'published' ? 'Published' : 'Unpublished'} guide "${previousEntry.title}"`,
      previousEntry,
      newEntry: updatedGuide,
    });
    revalidatePath('/admin/guides');
    revalidatePath(previousEntry.slug);
    revalidatePath('/', 'layout');
    updateTag('pages');
    updateTag(`page-slug-${previousEntry.slug}`);
    return { success: true };
  } catch (err) {
    console.error('updateGuideStatusAction failed:', err);
    return { success: false, error: err instanceof Error ? err.message : 'Failed to update guide visibility.' };
  }
}

export async function duplicateGuideAction(id: number) {
  await requireAdmin(['admin', 'content_editor', 'seo_manager']);

  try {
    const source = (await db.select().from(sitePages).where(eq(sitePages.id, id)).limit(1))[0];
    if (!source || !source.guideCategory) return { success: false, error: 'Guide not found.' };

    const baseSlug = (source.slug || '').replace(/^\/+|\/+$/g, '').toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 115) || 'guide';
    let slug = `/${baseSlug}-copy`;
    let suffix = 2;
    while ((await db.select({ id: sitePages.id }).from(sitePages).where(eq(sitePages.slug, slug)).limit(1)).length > 0) {
      const ending = `-copy-${suffix++}`;
      slug = `/${baseSlug.slice(0, 127 - ending.length)}${ending}`;
    }

    const copySuffix = ' (Copy)';
    const title = `${source.title.slice(0, 255 - copySuffix.length)}${copySuffix}`;
    const content = { ...source };
    delete (content as { id?: number }).id;
    const inserted = await db.insert(sitePages).values({
      ...content,
      title,
      slug,
      status: 'draft',
      createdAt: new Date(),
      updatedAt: new Date(),
    }).$returningId();
    const duplicate = inserted[0]?.id
      ? (await db.select().from(sitePages).where(eq(sitePages.id, inserted[0].id)).limit(1))[0]
      : null;

    await logAdminActivityAction({
      type: 'pages',
      action: 'Duplicated Guide',
      details: `Duplicated guide "${source.title}" as "${title}"`,
      previousEntry: source,
      newEntry: duplicate,
    });
    revalidatePath('/admin/guides');
    revalidatePath(slug);
    revalidatePath('/', 'layout');
    updateTag('pages');
    updateTag(`page-slug-${slug}`);
    return { success: true, guide: duplicate };
  } catch (err) {
    console.error('duplicateGuideAction failed:', err);
    return { success: false, error: err instanceof Error ? err.message : 'Failed to duplicate guide.' };
  }
}

export async function getDefaultSiteIdentity() {
  return {
    siteName: 'British Haj Travel',
    tagline: 'Trusted Hajj & Umrah Pilgrimage Travel Agency in UK',
    logo: '/images_BHT/bht-logo.png',
    logoAlt: 'British Haj Travel Logo',
    favicon: SITE_FAVICON_PATH,
    faviconAlt: 'British Haj Travel Favicon',
  };
}

let siteIdentityMemoryCache: any = null;

async function fetchSiteIdentityFromDb() {
  const res = await db.select().from(siteSettings).where(eq(siteSettings.key, 'site_identity')).limit(1);
  if (res && res.length > 0) {
    return safeJsonParse(res[0].value, siteIdentityMemoryCache || await getDefaultSiteIdentity());
  }
  return null;
}

export async function getSiteIdentity() {
  let identityData: any = null;
  try {
    const getCachedSiteIdentity = unstable_cache(
      fetchSiteIdentityFromDb,
      ['site-identity'],
      { tags: ['site-identity'], revalidate: CONTENT_CACHE_SECONDS }
    );
    identityData = await getCachedSiteIdentity();
  } catch (err) {
    console.warn('getSiteIdentity DB query failed, using defaults or cache:', err);
  }
  if (!identityData) identityData = siteIdentityMemoryCache || {};

  if (identityData) {
    // Search engines require one square favicon at a stable URL. Do not expose
    // timestamped Media Library uploads as the site's favicon.
    identityData.favicon = SITE_FAVICON_PATH;
    if (identityData.logo) {
      identityData.logo = identityData.logo.replace(/^https?:\/\/media\.britishhajjtravel\.com\/?/, '/media/');
    }
  }
  return identityData;
}

export async function saveSiteIdentityAction(data: any) {
  await requireAdmin(['admin']);

  try {
    data = { ...data, favicon: SITE_FAVICON_PATH };
    siteIdentityMemoryCache = data;
    const existing = await db.select().from(siteSettings).where(eq(siteSettings.key, 'site_identity')).limit(1);
    if (existing && existing.length > 0) {
      await db.update(siteSettings).set({ value: JSON.stringify(data), updatedAt: new Date() }).where(eq(siteSettings.key, 'site_identity'));
    } else {
      await db.insert(siteSettings).values({ key: 'site_identity', value: JSON.stringify(data) });
    }
    // Log Activity
    await logAdminActivityAction({
      type: 'settings',
      action: 'Updated Site Identity',
      details: `Branding settings updated: "${data.siteName || 'Site Identity'}"`,
    });

    revalidatePath('/', 'layout');
    updateTag('site-identity');
    return { success: true };
  } catch (err: any) {
    console.error('saveSiteIdentityAction DB write failed:', err);
    siteIdentityMemoryCache = null;
    return { success: false, error: 'Database write failed. Settings were not saved; check backend logs and retry.' };
  }
}

export async function getDefaultShareTools() {
  return {
    enabled: true,
    iconStyle: 'rounded-square', // rounded-square | circle | flat | minimal
    iconSize: 40,
    colorScheme: 'brand-colors', // brand-colors | monochrome | custom
    gapFromEdge: 20,
    verticalPosition: 'center', // top | center | bottom
    sidebarEdge: 'right', // left | right
    showLabels: true,
    hideOnScrollDown: false,
    openBehavior: 'popup', // popup | same-tab | new-tab
    delayBeforeShowing: 0,
    excludePages: '/cart, /checkout, /private',
    urlToShare: 'current', // current | custom
    customShareUrl: '',
    utmParameters: false,
    trackClicks: true,
    gaEventName: 'share_click',
    activePlatforms: [
      { id: 'facebook', name: 'Facebook', enabled: true, color: '#1877F2' },
      { id: 'whatsapp', name: 'WhatsApp', enabled: true, color: '#25D366' },
      { id: 'x', name: 'X (Twitter)', enabled: true, color: '#000000' },
      { id: 'email', name: 'Email', enabled: true, color: '#EA4335' },
      { id: 'linkedin', name: 'LinkedIn', enabled: true, color: '#0A66C2' },
      { id: 'pinterest', name: 'Pinterest', enabled: true, color: '#E60023' },
      { id: 'telegram', name: 'Telegram', enabled: true, color: '#24A1DE' },
    ],
  };
}

let shareToolsMemoryCache: any = null;

async function fetchShareToolsFromDb() {
  const res = await db.select().from(siteSettings).where(eq(siteSettings.key, 'share_tools')).limit(1);
  if (res && res.length > 0) {
    const parsed = safeJsonParse(res[0].value, null);
    if (parsed) {
      shareToolsMemoryCache = parsed;
      return parsed;
    }
  }
  return shareToolsMemoryCache || await getDefaultShareTools();
}

export async function getShareTools() {
  try {
    const getCachedShareTools = unstable_cache(
      fetchShareToolsFromDb,
      ['share-tools'],
      { tags: ['share-tools'], revalidate: CONTENT_CACHE_SECONDS }
    );
    return await getCachedShareTools();
  } catch (err) {
    console.error('getShareTools DB query failed:', err);
  }
  return shareToolsMemoryCache || getDefaultShareTools();
}

export async function saveShareToolsAction(data: any) {
  await requireAdmin(['admin']);

  shareToolsMemoryCache = data;
  try {
    const existing = await db.select().from(siteSettings).where(eq(siteSettings.key, 'share_tools')).limit(1);
    if (existing && existing.length > 0) {
      await db.update(siteSettings).set({ value: JSON.stringify(data), updatedAt: new Date() }).where(eq(siteSettings.key, 'share_tools'));
    } else {
      await db.insert(siteSettings).values({ key: 'share_tools', value: JSON.stringify(data) });
    }
    revalidatePath('/', 'layout');
    updateTag('share-tools');
    return { success: true };
  } catch (err: any) {
    console.error('saveShareToolsAction DB write failed:', err);
    shareToolsMemoryCache = null;
    return { success: false, error: 'Database write failed. Settings were not saved; check backend logs and retry.' };
  }
}

export async function getGlobalCss() {
  try {
    const res = await db.select().from(siteSettings).where(eq(siteSettings.key, 'global_css')).limit(1);
    if (res && res.length > 0) {
      return res[0].value;
    }
  } catch (err) {
    console.error('getGlobalCss DB query failed:', err);
  }
  return '';
}

export async function saveGlobalCssAction(css: string) {
  await requireAdmin(['admin']);

  try {
    const existing = await db.select().from(siteSettings).where(eq(siteSettings.key, 'global_css')).limit(1);
    if (existing && existing.length > 0) {
      await db.update(siteSettings).set({ value: css, updatedAt: new Date() }).where(eq(siteSettings.key, 'global_css'));
    } else {
      await db.insert(siteSettings).values({ key: 'global_css', value: css });
    }
    // Log Activity
    await logAdminActivityAction({
      type: 'settings',
      action: 'Updated Global Custom CSS',
      details: 'Custom CSS style sheet updated',
    });

    revalidatePath('/', 'layout');
    return { success: true };
  } catch (err: any) {
    console.error('saveGlobalCssAction database write failed:', err);
    return { success: false, error: 'Custom CSS was not saved. Check backend logs.' };
  }
}

export async function updatePageOrderAction(orderedIds: number[]) {
  await requireAdmin(['admin', 'content_editor', 'seo_manager']);

  try {
    const existing = await db.select().from(siteSettings).where(eq(siteSettings.key, 'ordered_pages')).limit(1);
    if (existing && existing.length > 0) {
      await db.update(siteSettings).set({ value: JSON.stringify(orderedIds), updatedAt: new Date() }).where(eq(siteSettings.key, 'ordered_pages'));
    } else {
      await db.insert(siteSettings).values({ key: 'ordered_pages', value: JSON.stringify(orderedIds) });
    }

    // Log Activity
    await logAdminActivityAction({
      type: 'pages',
      action: 'Reordered CMS Pages',
      details: `Reordered ${orderedIds.length} CMS pages sequence`,
    });

    revalidatePath('/admin/pages');
    return { success: true };
  } catch (err: any) {
    console.error('updatePageOrderAction database write failed:', err);
    return { success: false, error: 'Page order could not be saved.' };
  }
}

export async function updatePageStatusAction(id: number, status: 'published' | 'draft') {
  await requireAdmin(['admin', 'content_editor', 'seo_manager']);

  try {
    const [page] = await db.select({ slug: sitePages.slug }).from(sitePages).where(eq(sitePages.id, id)).limit(1);
    if (!page) return { success: false, error: 'Page not found.' };
    await db.update(sitePages).set({ status, updatedAt: new Date() }).where(eq(sitePages.id, id));

    // Log Activity
    await logAdminActivityAction({
      type: 'pages',
      action: 'Updated Page Status',
      details: `Page ID #${id} status changed to "${status}"`,
    });

    revalidatePath('/admin/pages');
    revalidatePath(page.slug);
    revalidatePath('/', 'layout');
    updateTag('pages');
    return { success: true };
  } catch (err: any) {
    console.error('updatePageStatusAction DB error:', err);
    return { success: false, error: err.message || 'Failed to update status' };
  }
}

export async function duplicatePageAction(id: number) {
  await requireAdmin(['admin', 'content_editor', 'seo_manager']);
  if (!Number.isSafeInteger(id) || id < 1) return { success: false, error: 'Invalid page ID.' };

  try {
    const [source] = await db.select().from(sitePages).where(eq(sitePages.id, id)).limit(1);
    if (!source || source.guideCategory) return { success: false, error: 'Page not found.' };

    const baseSlug = source.slug.replace(/-\d+$/, '');
    let suffixText = '-copy';
    let slug = `${baseSlug.slice(0, 128 - suffixText.length)}${suffixText}`;
    let suffix = 2;
    while ((await db.select({ id: sitePages.id }).from(sitePages).where(eq(sitePages.slug, slug)).limit(1)).length > 0) {
      suffixText = `-copy-${suffix++}`;
      slug = `${baseSlug.slice(0, 128 - suffixText.length)}${suffixText}`;
    }

    const title = `Copy of ${source.title}`.slice(0, 255);
    const inserted = await db.insert(sitePages).values({
      ...source,
      id: undefined,
      title,
      slug,
      status: 'draft',
      showInMenu: false,
      createdAt: new Date(),
      updatedAt: new Date(),
    }).$returningId();
    const pageId = inserted[0]?.id;
    if (!pageId) return { success: false, error: 'Unable to create the duplicate page.' };
    const [duplicatePage] = await db.select().from(sitePages).where(eq(sitePages.id, pageId)).limit(1);
    if (!duplicatePage) return { success: false, error: 'The duplicate page was created but could not be reloaded.' };

    await logAdminActivityAction({
      type: 'pages',
      action: 'Duplicated CMS Page',
      details: `${source.title} → ${title} (${slug})`,
      previousEntry: { id: source.id, title: source.title, slug: source.slug },
      newEntry: { id: pageId, title, slug, status: 'draft' },
    });
    revalidatePath('/admin/pages');
    revalidatePath('/admin/pages/edit');
    return { success: true, page: duplicatePage };
  } catch (error) {
    console.error('duplicatePageAction failed:', error);
    return { success: false, error: 'Unable to duplicate the page.' };
  }
}

let loginAuthMemoryCache: any = null;

export async function getDefaultLoginAuthSettings() {
  return {
    backgroundImage: '',
    backgroundAlt: 'Login screen background image',
    footerText: '© 2026 British Haj Travel LTD. All Rights Reserved.',
    maintenanceMode: false,
    maintenanceScope: 'entire_site',
    maintenancePaths: [],
  };
}

async function fetchLoginAuthSettingsFromDb() {
  const res = await db.select().from(siteSettings).where(eq(siteSettings.key, 'login_auth_settings')).limit(1);
  if (res && res.length > 0) {
    const parsed = safeJsonParse(res[0].value, null);
    if (parsed) {
      loginAuthMemoryCache = parsed;
      return parsed;
    }
  }
  return loginAuthMemoryCache || await getDefaultLoginAuthSettings();
}

export async function getLoginAuthSettings() {
  try {
    const getCachedLoginAuthSettings = unstable_cache(
      fetchLoginAuthSettingsFromDb,
      ['login-auth-settings'],
      { tags: ['login-auth-settings'], revalidate: CONTENT_CACHE_SECONDS }
    );
    return await getCachedLoginAuthSettings();
  } catch (err) {
    console.warn('getLoginAuthSettings DB query failed, using defaults or cache:', err);
  }
  return loginAuthMemoryCache || getDefaultLoginAuthSettings();
}

export async function saveLoginAuthSettingsAction(data: any) {
  await requireAdmin(['admin']);

  const requestedPaths = Array.isArray(data?.maintenancePaths) ? data.maintenancePaths : [];
  const normalizedPaths = [...new Set(requestedPaths.filter((path: unknown): path is string =>
    typeof path === 'string' && path.startsWith('/') && !path.startsWith('//') &&
    !path.includes('\\') && !path.includes('?') && !path.includes('#') && path.length <= 190 &&
    !/^\/(?:admin|letstravel|api|_next)(?:\/|$)/i.test(path)
  ).map((path: string) => path.replace(/\/+$/, '') || '/'))];
  if (normalizedPaths.length > 250 || requestedPaths.length !== normalizedPaths.length) {
    return { success: false, error: 'Select up to 250 unique valid public-page paths.' };
  }
  if (data?.maintenanceMode && data?.maintenanceScope === 'selected_pages' && !normalizedPaths.length) {
    return { success: false, error: 'Select at least one public page or choose the entire website.' };
  }
  const safeData = {
    backgroundImage: typeof data?.backgroundImage === 'string' ? data.backgroundImage.slice(0, 2048) : '',
    backgroundAlt: typeof data?.backgroundAlt === 'string' ? data.backgroundAlt.slice(0, 300) : '',
    footerText: typeof data?.footerText === 'string' ? data.footerText.slice(0, 1000) : '',
    maintenanceMode: data?.maintenanceMode === true,
    maintenanceScope: data?.maintenanceScope === 'selected_pages' ? 'selected_pages' : 'entire_site',
    maintenancePaths: normalizedPaths,
  };
  try {
    const existing = await db.select().from(siteSettings).where(eq(siteSettings.key, 'login_auth_settings')).limit(1);
    if (existing && existing.length > 0) {
      await db.update(siteSettings).set({ value: JSON.stringify(safeData), updatedAt: new Date() }).where(eq(siteSettings.key, 'login_auth_settings'));
    } else {
      await db.insert(siteSettings).values({ key: 'login_auth_settings', value: JSON.stringify(safeData) });
    }
    loginAuthMemoryCache = safeData;
    // Log Activity
    await logAdminActivityAction({
      type: 'settings',
      action: 'Updated Security Settings',
      details: 'Login screen and security options saved',
    });

    revalidatePath('/letstravel');
    revalidatePath('/', 'layout');
    updateTag('login-auth-settings');
    return { success: true };
  } catch (err: any) {
    console.error('saveLoginAuthSettingsAction database write failed:', err);
    return { success: false, error: 'Login settings were not saved. Check backend logs.' };
  }
}

export interface DisclaimerSettings {
  enabled: boolean;
  image: string;
  altText?: string;
}

let disclaimerMemoryCache: any = null;

export async function getDisclaimerSettings(): Promise<DisclaimerSettings> {
  try {
    const res = await db.select().from(siteSettings).where(eq(siteSettings.key, 'disclaimer_settings')).limit(1);
    if (res && res.length > 0) {
      try {
        const parsed = JSON.parse(res[0].value);
        disclaimerMemoryCache = parsed;
        return parsed;
      } catch (parseErr) {
        console.warn('getDisclaimerSettings JSON parse error, falling back to default:', parseErr);
      }
    }
  } catch (err) {
    console.warn('getDisclaimerSettings DB query failed, falling back to default:', err);
  }
  return disclaimerMemoryCache || { enabled: false, image: '', altText: 'Disclaimer Popup Image' };
}

export async function saveDisclaimerSettingsAction(data: DisclaimerSettings) {
  await requireAdmin(['admin']);

  if (typeof data?.enabled !== 'boolean' || typeof data?.image !== 'string' || (data.enabled && !data.image.trim()) || data.image.length > 2048 ||
    (data.image.trim() && !data.image.startsWith('/') && !/^https:\/\/[^\s]+$/i.test(data.image))) {
    return { success: false, error: 'Supply a valid HTTPS or site-relative image URL when enabling the disclaimer.' };
  }
  const safeData = { enabled: data.enabled, image: data.image.trim(), altText: typeof data.altText === 'string' ? data.altText.slice(0, 300) : 'Disclaimer Popup Image' };
  try {
    const existing = await db.select().from(siteSettings).where(eq(siteSettings.key, 'disclaimer_settings')).limit(1);
    if (existing && existing.length > 0) {
      await db.update(siteSettings).set({ value: JSON.stringify(safeData), updatedAt: new Date() }).where(eq(siteSettings.key, 'disclaimer_settings'));
    } else {
      await db.insert(siteSettings).values({ key: 'disclaimer_settings', value: JSON.stringify(safeData) });
    }
    disclaimerMemoryCache = safeData;
    await logAdminActivityAction({ type: 'settings', action: 'Updated Disclaimer Popup', details: safeData.enabled ? 'Disclaimer popup enabled' : 'Disclaimer popup disabled' });
    revalidatePath('/', 'layout');
    return { success: true };
  } catch (err: any) {
    console.error('saveDisclaimerSettingsAction database write failed:', err);
    disclaimerMemoryCache = null;
    return { success: false, error: 'Disclaimer settings were not saved. Check backend logs.' };
  }
}

let formsSettingsMemoryCache: any = null;

export async function clearFormsSettingsCache() {
  formsSettingsMemoryCache = null;
}

const DEFAULT_FORM_FIELDS_STATE: Record<string, Array<{ id: string; label: string; type: string; placeholder: string; required: boolean }>> = {
  umrahRegistrationForm: [
    { id: 'name', label: 'Name', type: 'text', placeholder: 'Name', required: true },
    { id: 'email', label: 'Email', type: 'email', placeholder: 'Email', required: true },
    { id: 'phone', label: 'Phone', type: 'tel', placeholder: 'xxxx-xxxx xxx', required: true },
    { id: 'postcode', label: 'Postcode', type: 'text', placeholder: 'Postcode', required: false },
    { id: 'airport', label: 'Airport', type: 'select', placeholder: 'London (LON)', required: true },
    { id: 'packageTier', label: 'Umrah Package', type: 'select', placeholder: '5-Star', required: true },
    { id: 'travelDate', label: 'Estimated Date of Travel', type: 'date', placeholder: 'Select Date', required: true },
    { id: 'passengers', label: 'Number of Passengers', type: 'number', placeholder: 'Number of Passengers', required: true },
    { id: 'makkahDays', label: 'Number of Days in Makkah', type: 'select', placeholder: '10', required: true },
    { id: 'madinahDays', label: 'Number of Days in Madinah', type: 'select', placeholder: '8', required: true },
  ],
  hajjRegistrationForm: [
    { id: 'name', label: 'Name', type: 'text', placeholder: 'Name', required: true },
    { id: 'email', label: 'Email', type: 'email', placeholder: 'Email', required: true },
    { id: 'phone', label: 'Phone', type: 'tel', placeholder: 'xxxx-xxxx xxx', required: true },
    { id: 'postcode', label: 'Postcode', type: 'text', placeholder: 'Postcode', required: true },
    { id: 'airport', label: 'Airport', type: 'select', placeholder: 'London (LON)', required: true },
    { id: 'packageTier', label: 'Hajj Package', type: 'select', placeholder: '5-Star', required: true },
    { id: 'passengers', label: 'Number of Passengers', type: 'number', placeholder: 'Number of Passengers', required: true },
    { id: 'days', label: 'Number of Days', type: 'select', placeholder: '12 Days Packages', required: true },
    { id: 'room', label: 'Room Size', type: 'select', placeholder: 'Double Room', required: true },
    { id: 'budget', label: 'Budget per person', type: 'select', placeholder: '5K - 7K', required: true },
  ],
  yosrHajjForm: [
    { id: 'name', label: 'Name', type: 'text', placeholder: 'Name', required: true },
    { id: 'email', label: 'Email', type: 'email', placeholder: 'Email', required: true },
    { id: 'phone', label: 'Phone', type: 'tel', placeholder: 'xxxx-xxxx xxx', required: true },
    { id: 'postcode', label: 'Postcode', type: 'text', placeholder: 'Postcode', required: true },
    { id: 'airport', label: 'Airport', type: 'select', placeholder: 'London (LON)', required: true },
    { id: 'packageTier', label: 'Hajj Package', type: 'select', placeholder: '5-Star', required: true },
    { id: 'passengers', label: 'Number of Passengers', type: 'number', placeholder: 'Number of Passengers', required: true },
    { id: 'days', label: 'Number of Days', type: 'select', placeholder: '12 Days Packages', required: true },
    { id: 'room', label: 'Room Size', type: 'select', placeholder: 'Double Room', required: true },
    { id: 'budget', label: 'Budget per person', type: 'select', placeholder: '5K - 7K', required: true },
  ],
  baanHoldingHajjForm: [
    { id: '1', label: 'Name', type: 'text', placeholder: 'Name', required: true },
    { id: '2', label: 'Email', type: 'email', placeholder: 'Email', required: true },
    { id: '3', label: 'Phone', type: 'tel', placeholder: 'Phone', required: true },
    { id: '4', label: 'Postcode', type: 'text', placeholder: 'Postcode', required: true },
    { id: '5', label: 'Airport', type: 'select', placeholder: 'London (LON)', required: true },
    { id: '6', label: 'Hajj Package', type: 'select', placeholder: '5-Star', required: true },
    { id: '7', label: 'Number of Passengers', type: 'number', placeholder: '1', required: true },
    { id: '8', label: 'Number of Days', type: 'select', placeholder: '12 Days Packages', required: true },
    { id: '9', label: 'Room Size', type: 'select', placeholder: 'Double Room', required: true },
    { id: '10', label: 'Budget per person', type: 'select', placeholder: '5K - 7K', required: true },
  ],
  quoteForm: [
    { id: '1', label: 'Your Name', type: 'text', placeholder: 'Full Name', required: true },
    { id: '2', label: 'Phone Number', type: 'tel', placeholder: '+44 177 2252 996', required: true },
    { id: '3', label: 'Email Address', type: 'email', placeholder: 'Email', required: true },
    { id: '4', label: 'Package', type: 'select', placeholder: 'Package choice', required: true },
    { id: '5', label: 'Departure Date', type: 'date', placeholder: 'mm/dd/yyyy', required: true },
    { id: '6', label: 'Number of Adults', type: 'number', placeholder: '1', required: true },
  ],
  packageDetailForm: [
    { id: '1', label: 'Full Name', type: 'text', placeholder: 'Full Name', required: true },
    { id: '2', label: 'Phone Number', type: 'tel', placeholder: '+44', required: true },
    { id: '3', label: 'Email Address', type: 'email', placeholder: 'Email', required: true },
    { id: '4', label: 'Adults', type: 'select', placeholder: '1', required: true },
    { id: '5', label: 'Children', type: 'select', placeholder: '0', required: false },
    { id: '6', label: 'Infants', type: 'select', placeholder: '0', required: false },
    { id: '7', label: 'Select Start Date', type: 'date', placeholder: 'e.g. Nov 17, 2026', required: true },
    { id: '8', label: 'Package Type', type: 'select', placeholder: '£ 2,695 - Quad Occupancy', required: true },
  ],
  hajjPackageDetailForm: [
    { id: '1', label: 'Full Name', type: 'text', placeholder: 'Full Name', required: true },
    { id: '2', label: 'Phone Number', type: 'tel', placeholder: '+44', required: true },
    { id: '3', label: 'Email Address', type: 'email', placeholder: 'Email', required: true },
    { id: '4', label: 'Adults', type: 'select', placeholder: '1', required: true },
    { id: '5', label: 'Children', type: 'select', placeholder: '0', required: false },
    { id: '6', label: 'Infants', type: 'select', placeholder: '0', required: false },
    { id: '7', label: 'Package Type', type: 'select', placeholder: '£ 12,995 - Quad Occupancy', required: true },
  ],
  hajjCustomizeForm: [
    { id: '1', label: 'Full Name', type: 'text', placeholder: 'Full Name', required: true },
    { id: '2', label: 'Email Address', type: 'email', placeholder: 'Email', required: true },
    { id: '3', label: 'Phone Number', type: 'tel', placeholder: '+44 177 2252 996', required: true },
    { id: '4', label: 'Room Occupancy', type: 'select', placeholder: 'Quad / Triple / Double', required: true },
  ],
  contact: [
    { id: '1', label: 'Full Name', type: 'text', placeholder: 'Full Name', required: true },
    { id: '2', label: 'Email Address', type: 'email', placeholder: 'name@example.com', required: true },
    { id: '3', label: 'Phone Number', type: 'tel', placeholder: '+44 795 7197 390', required: true },
    { id: '4', label: 'Subject', type: 'text', placeholder: 'Inquiry subject', required: false },
    { id: '5', label: 'Message', type: 'textarea', placeholder: 'Write your message here...', required: true },
  ],
  packageInquiry: [
    { id: '1', label: 'Pilgrim Name', type: 'text', placeholder: 'Lead pilgrim full name', required: true },
    { id: '2', label: 'Contact Phone', type: 'tel', placeholder: '+44 795 7197 390', required: true },
    { id: '3', label: 'Email Address', type: 'email', placeholder: 'name@example.com', required: true },
    { id: '4', label: 'Select Package', type: 'select', placeholder: 'Select package choice', required: true },
    { id: '5', label: 'Number of Travelers', type: 'text', placeholder: 'e.g. 4 adults', required: true },
    { id: '6', label: 'Special Notes', type: 'textarea', placeholder: 'Any special requests...', required: false },
  ],
  visaConsultation: [
    { id: '1', label: 'Applicant Name', type: 'text', placeholder: 'Full passport name', required: true },
    { id: '2', label: 'Nationality', type: 'text', placeholder: 'e.g. British', required: true },
    { id: '3', label: 'Passport Type', type: 'select', placeholder: 'Regular / Diplomatic', required: true },
    { id: '4', label: 'Destination', type: 'text', placeholder: 'Saudi Arabia', required: true },
    { id: '5', label: 'Phone Number', type: 'tel', placeholder: '+44 795 7197 390', required: true },
    { id: '6', label: 'Consultation Details', type: 'textarea', placeholder: 'Describe your visa needs...', required: false },
  ],
  umrahVisaOrder: [
    { id: 'name', label: 'Name', type: 'text', placeholder: 'Enter your full name', required: true },
    { id: 'email', label: 'Email', type: 'email', placeholder: 'Enter your email address', required: true },
    { id: 'mobile', label: 'Mobile Number', type: 'tel', placeholder: 'Enter your mobile number', required: true },
    { id: 'quantity', label: 'Quantity', type: 'number', placeholder: 'Enter number of travellers', required: true },
    { id: 'travelDate', label: 'Travel Date', type: 'date', placeholder: 'mm/dd/yyyy', required: true },
  ],
  flightInquiry: [
    { id: '1', label: 'Full Name (As per Passport)', type: 'text', placeholder: 'Full Name', required: true },
    { id: '2', label: 'Email Address', type: 'email', placeholder: 'example@email.com', required: true },
    { id: '3', label: 'Phone Number', type: 'tel', placeholder: '+44 795 7197 390', required: true },
    { id: '4', label: 'Departure City', type: 'text', placeholder: 'e.g. London', required: true },
    { id: '5', label: 'Destination City', type: 'text', placeholder: 'e.g. Jeddah', required: true },
    { id: '6', label: 'Travel Date', type: 'date', placeholder: 'e.g. March 10, 2025', required: true },
    { id: '7', label: 'Return Date (if round trip)', type: 'date', placeholder: 'e.g. March 20, 2025', required: false },
    { id: '8', label: 'Trip Type', type: 'select', placeholder: 'One-Way / Round Trip', required: true },
    { id: '9', label: 'Passengers', type: 'select', placeholder: '1, 2, 3...', required: true },
    { id: '10', label: 'Class', type: 'select', placeholder: 'Economy / Business / First Class', required: true },
    { id: '11', label: 'Message', type: 'richtext', placeholder: 'Special request (seat, baggage, meal preference...)', required: false },
  ],
  dropUsMessage: [
    { id: '1', label: 'Full Name', type: 'text', placeholder: 'Full Name', required: true },
    { id: '2', label: 'Email Address', type: 'email', placeholder: 'Email Address', required: true },
    { id: '3', label: 'Phone Number', type: 'tel', placeholder: 'Phone Number', required: false },
    { id: '4', label: 'Select Package', type: 'select', placeholder: 'Select Package', required: false },
    { id: '5', label: 'Message', type: 'textarea', placeholder: 'Your Message', required: false },
  ],
  blogSidebarForm: [
    { id: '1', label: 'Full Name', type: 'text', placeholder: 'Full Name', required: true },
    { id: '2', label: 'Phone Number', type: 'tel', placeholder: '+44 177 2252 996', required: true },
    { id: '3', label: 'Email Address', type: 'email', placeholder: 'Email', required: true },
    { id: '4', label: 'Select Package', type: 'select', placeholder: 'Select Hajj or Umrah package', required: true },
    { id: '5', label: 'Travel Month', type: 'select', placeholder: 'Preferred travel month', required: false },
    { id: '6', label: 'Adults', type: 'select', placeholder: '1', required: true },
    { id: '7', label: 'Children', type: 'select', placeholder: '0', required: false },
  ],
};

const DEFAULT_FORMS_DATA: Record<string, any> = {
  umrahRegistrationForm: { title: 'Umrah Enquiry 2026-27 Form', subtitle: 'Reusable Umrah registration form, place on any published CMS page.', recipientEmail: '', successMessage: 'Your Umrah enquiry has been received. We will be in touch.', enabled: true, buttonText: 'Submit', fieldsCount: 10 },
  hajjRegistrationForm: { title: 'Hajj 2027 Registration Form', subtitle: 'Reusable Hajj registration form. Add it from Admin > Pages > Sections.', recipientEmail: '', successMessage: 'Your Hajj registration enquiry was received.', enabled: true, buttonText: 'Submit', fieldsCount: 10 },
  yosrHajjForm: { title: 'YOSR Al Mashaer Hajj Form', subtitle: 'Branded YOSR form. Add it from Admin > Pages > Sections.', recipientEmail: '', successMessage: 'Your YOSR Al Mashaer Hajj registration enquiry was received.', enabled: true, buttonText: 'Submit', fieldsCount: 10 },
  baanHoldingHajjForm: { title: 'BAAN Holding Hajj — Registration of Interest', subtitle: 'Enquiry popup at /baan-holding-hajj', recipientEmail: 'booking@britishhajjtravel.com', successMessage: 'Your Hajj 2027 interest has been registered.', enabled: true, buttonText: 'Submit Enquiry', fieldsCount: 10 },
  quoteForm: {
    title: 'Homepage Hero Banner — Get a Free Quote Form',
    subtitle: 'Inline quote form embedded in the Homepage & Umrah landing page hero banner.',
    recipientEmail: 'saudivisa@britishhajjtravel.com',
    successMessage: 'Thank you! Your quote request has been received.',
    enabled: true,
    buttonText: 'Submit Quote',
    fieldsCount: 6,
  },
  packageDetailForm: {
    title: 'Umrah Package Booking Form (Detail Page & Popup Modal)',
    subtitle: 'Primary booking form used across individual Umrah detail pages (/package/[slug]) and the “Book Now” popup modal.',
    recipientEmail: 'booking@britishhajjtravel.com',
    successMessage: 'Your package booking request has been submitted.',
    enabled: true,
    buttonText: 'Book Package',
    fieldsCount: 8,
  },
  hajjPackageDetailForm: {
    title: 'Hajj Package Booking Form (Detail Page & Popup Modal)',
    subtitle: 'Dedicated booking form used across individual Hajj detail pages (/package/[slug]) and the “Book Now” popup modal.',
    recipientEmail: 'booking@britishhajjtravel.com',
    successMessage: 'Your Hajj package booking request has been submitted.',
    enabled: true,
    buttonText: 'Book Hajj 2027',
    fieldsCount: 7,
  },
  hajjCustomizeForm: {
    title: 'Hajj Page — Customize Your Hajj Package Form',
    subtitle: 'Inline quote form on the /hajj page for custom Hajj 2027 package requests.',
    recipientEmail: 'saudivisa@britishhajjtravel.com',
    successMessage: 'Thank you! Your Hajj inquiry has been received.',
    enabled: true,
    buttonText: 'Submit Hajj Inquiry',
    fieldsCount: 4,
  },
  contact: {
    title: 'Contact Page — Enquiry Form',
    subtitle: 'Primary contact form on the /contact page for general enquiries & support.',
    recipientEmail: 'saudivisa@britishhajjtravel.com',
    successMessage: 'Thank you! Your message has been received. Our team will contact you shortly.',
    enabled: true,
    buttonText: 'Send Message',
    fieldsCount: 5,
  },
  packageInquiry: {
    title: 'Pilgrimage Package — Custom Inquiry Form',
    subtitle: 'Dynamic inquiry form placed on Umrah/Hajj package listing pages via Page Builder.',
    recipientEmail: 'booking@britishhajjtravel.com',
    successMessage: 'Package inquiry submitted successfully! A representative will call you soon.',
    enabled: true,
    buttonText: 'Submit Package Inquiry',
    fieldsCount: 6,
  },
  visaConsultation: {
    title: 'Visa Services — Consultation Form',
    subtitle: 'Saudi eVisa & Pilgrimage visa consultation form placed via Page Builder on visa pages.',
    recipientEmail: 'visas@britishhajjtravel.com',
    successMessage: 'Visa application submitted! We will process your requirements immediately.',
    enabled: true,
    buttonText: 'Submit Visa Request',
    fieldsCount: 6,
  },
  umrahVisaOrder: {
    title: 'Umrah Visa Order Form',
    subtitle: 'Please fill in your information to order your Umrah Visa.',
    recipientEmail: 'visas@britishhajjtravel.com',
    successMessage: 'Umrah Visa request submitted! We will contact you shortly.',
    enabled: true,
    buttonText: 'Request Umrah Visa',
    fieldsCount: 5,
  },
  flightInquiry: {
    title: 'Flights Page — Booking Inquiry Form',
    subtitle: 'Flight quote & booking assistance form on the flights page.',
    recipientEmail: 'flights@britishhajjtravel.com',
    successMessage: 'Flight request received! We will send available flight options to your email.',
    enabled: true,
    buttonText: 'Request Booking',
    fieldsCount: 11,
  },
  dropUsMessage: {
    title: 'General — Drop Us A Message Form',
    subtitle: 'General purpose contact form used across multiple pages via Page Builder.',
    recipientEmail: 'saudivisa@britishhajjtravel.com',
    successMessage: 'Thank you! Your message has been received.',
    enabled: true,
    buttonText: 'Send Enquiry',
    fieldsCount: 5,
  },
  blogSidebarForm: {
    title: 'Blog Detail Page — Sidebar Booking Form',
    subtitle: 'Sticky sidebar booking widget shown on every blog/article detail page.',
    recipientEmail: 'booking@britishhajjtravel.com',
    successMessage: 'Your booking inquiry has been submitted.',
    enabled: true,
    buttonText: 'Book Your Trip',
    fieldsCount: 7,
  },
};

const DEFAULT_EMAIL_CONFIGS: any = {
  sendToEmail: '',
  emailSubjectLine: '[form_name]',
  fromName: 'British Haj Travel UK',
  fromEmail: '',
  replyTo: '',
  successHeading: 'Request Received Successfully!',
  successDescription: 'Thank you! Your request has been submitted. Our team will contact you shortly.',
  formRoutes: {},
  formCcRoutes: {},
  formBccRoutes: {},
  formRoutingRules: [],
};

async function readFullFormsSettings() {
  if (formsSettingsMemoryCache) return formsSettingsMemoryCache;
  try {
    const setting = await db.select().from(siteSettings).where(eq(siteSettings.key, 'forms_settings')).limit(1);
    if (setting && setting.length > 0) {
      const parsed: any = safeJsonParse(setting[0].value, null);
      if (parsed) {
        // Deep merge saved DB settings with comprehensive defaults so newly added forms/fields are never lost
        const mergedFormsData = { ...DEFAULT_FORMS_DATA, ...(parsed.formsData || (parsed.quoteForm ? parsed : {})) };
        const mergedFormFieldsState = { ...DEFAULT_FORM_FIELDS_STATE, ...(parsed.formFieldsState || {}) };

        // Ensure every form in formsData has non-empty field state if available in default
        Object.keys(DEFAULT_FORM_FIELDS_STATE).forEach((k) => {
          if (!mergedFormFieldsState[k] || mergedFormFieldsState[k].length === 0) {
            mergedFormFieldsState[k] = DEFAULT_FORM_FIELDS_STATE[k];
          }
        });

        // Saved routing is authoritative, including empty recipient fields.
        // Only old per-form rules are grouped by identical recipient channels.
        const savedConfig = parsed.emailConfigs || {};
        const hasSavedRules = Array.isArray(savedConfig.formRoutingRules);
        const legacyRules = !hasSavedRules
          ? Object.keys({ ...(savedConfig.formRoutes || {}), ...(savedConfig.formCcRoutes || {}), ...(savedConfig.formBccRoutes || {}) })
            .map((form) => ({
              id: `form_${form}`, forms: [form],
              sendTo: savedConfig.formRoutes?.[form] || '',
              cc: savedConfig.formCcRoutes?.[form] || '',
              bcc: savedConfig.formBccRoutes?.[form] || '',
            }))
          : [];
        const normalizedRules = normalizeFormRoutingRules(hasSavedRules ? savedConfig.formRoutingRules : legacyRules);

        const mergedEmailConfigs = {
          ...DEFAULT_EMAIL_CONFIGS,
          ...(parsed.emailConfigs || {}),
          formRoutingRules: normalizedRules,
        };

        const result = {
          formsData: mergedFormsData,
          formFieldsState: mergedFormFieldsState,
          emailConfigs: mergedEmailConfigs,
          emailTemplateHtml: getSharedEmailTemplateHtml(parsed.emailTemplateHtml),
          formEmailTemplates: mergeFormEmailTemplates(parsed.formEmailTemplates, normalizedRules, mergedEmailConfigs.replyTo),
        };

        formsSettingsMemoryCache = result;
        return result;
      }
    }
  } catch (err) {
    console.warn('getFormsSettings DB query failed, using defaults or cache:', err);
  }

  const defaultResult = {
    formsData: DEFAULT_FORMS_DATA,
    formFieldsState: DEFAULT_FORM_FIELDS_STATE,
    emailConfigs: DEFAULT_EMAIL_CONFIGS,
    emailTemplateHtml: getEditableEmailTemplateHtml(),
    formEmailTemplates: mergeFormEmailTemplates(undefined),
  };

  return formsSettingsMemoryCache || defaultResult;
}

/** Browser-accessible form presentation only. Never expose SMTP/routing credentials. */
export async function getFormsSettings(): Promise<Record<string, any>> {
  const full = await readFullFormsSettings();
  const formsData = JSON.parse(JSON.stringify(full.formsData || {}));
  for (const value of Object.values(formsData) as any[]) {
    if (value && typeof value === 'object') {
      delete value.recipientEmail;
      delete value.sendTo;
      delete value.cc;
      delete value.bcc;
    }
  }
  return { ...formsData, formsData, formFieldsState: full.formFieldsState };
}

/** Protected editor settings including email routing and templates. */
export async function getAdminFormsSettings() {
  await requireAdmin(['admin']);
  const saved = await readFullFormsSettings();
  const emailConfigs = { ...(saved.emailConfigs || {}) };
  const smtpPasswordConfigured = Boolean(process.env.SMTP_PASS);
  for (const key of ['smtpPassword', 'smtpHost', 'smtpPort', 'smtpUsername', 'smtpEncryption']) delete emailConfigs[key];
  return { ...saved, emailConfigs, smtpPasswordConfigured };
}

export async function saveFormsSettingsAction(settingsData: any) {
  await requireAdmin(['admin']);

  const nextSettings = JSON.parse(JSON.stringify(settingsData || {}));
  // Preserve legacy shared-template fallback for older forms; the current editor
  // uses independent per-form templates and must not require old {{...}} tokens.
  delete nextSettings.emailTemplates;
  if (typeof nextSettings.emailTemplateHtml === 'string' && nextSettings.emailTemplateHtml.length > 250000) {
    return { success: false, error: 'The legacy shared email template exceeds the 250 KB limit.' };
  }
  nextSettings.emailTemplateHtml = getSharedEmailTemplateHtml(nextSettings.emailTemplateHtml);
  const emailConfigs = nextSettings.emailConfigs || {};
  for (const key of ['smtpPassword', 'smtpHost', 'smtpPort', 'smtpUsername', 'smtpEncryption']) delete emailConfigs[key];

  // Normalize recipient fields when settings are saved as well as when mail is
  // sent. The send-time pass remains the final safety net for older DB values.
  if (emailConfigs.sendToEmail) {
    if (hasInvalidEmailRecipient(emailConfigs.sendToEmail)) {
      return { success: false, error: 'Invalid email address in the default To recipients.' };
    }
    emailConfigs.sendToEmail = normalizeEmailRecipients(emailConfigs.sendToEmail).join(', ');
  }

  for (const routeKey of ['formRoutes', 'formCcRoutes', 'formBccRoutes']) {
    const routes = emailConfigs[routeKey];
    if (!routes || typeof routes !== 'object') continue;
    for (const [formKey, value] of Object.entries(routes)) {
      if (!value) continue;
      if (hasInvalidEmailRecipient(value)) {
        return { success: false, error: `Invalid email recipient in ${routeKey}.${formKey}.` };
      }
      routes[formKey] = normalizeEmailRecipients(value).join(', ');
    }
  }

  if (String(emailConfigs.fromName || '').length > 120) return { success: false, error: 'FROM NAME is too long (maximum 120 characters).' };
  for (const field of ['fromEmail', 'replyTo'] as const) {
    const value = String(emailConfigs[field] || '').trim();
    if (value && !/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(value)) {
      return { success: false, error: `Invalid ${field} email address.` };
    }
    emailConfigs[field] = value;
  }
  if (String(emailConfigs.emailSubjectLine || '').length > 240) return { success: false, error: 'Subject pattern is too long (maximum 240 characters).' };
  const routingRules = Array.isArray(emailConfigs.formRoutingRules) ? emailConfigs.formRoutingRules : [];
  const assignedForms = new Map<string, string>();
  const usedRuleIds = new Set<string>();
  const knownFormIds = new Set(Object.keys(nextSettings.formsData || {}));
  const normalizedRules: any[] = [];
  for (let index = 0; index < routingRules.length; index += 1) {
    const rule = routingRules[index] || {};
    const id = String(rule.id || `rule_${index + 1}`);
    if (usedRuleIds.has(id)) return { success: false, error: `Duplicate email routing rule ID: ${id}.` };
    usedRuleIds.add(id);
    const forms: string[] = Array.isArray(rule.forms)
      ? Array.from(
        new Set<string>(
          rule.forms
            .filter((form: unknown): form is string => typeof form === 'string' && form.trim().length > 0)
            .map((form: string) => form.trim())
        )
      )
      : [];

    for (const form of forms) {
      if (knownFormIds.size && !knownFormIds.has(form)) {
        return { success: false, error: `Unknown form assigned to email routing rule: ${form}.` };
      }
      const previous = assignedForms.get(form);
      if (previous && previous !== id) {
        return { success: false, error: `Form "${form}" is assigned to multiple email routing rules.` };
      }
      assignedForms.set(form, id);
    }

    for (const [field, value] of [['sendTo', rule.sendTo], ['cc', rule.cc], ['bcc', rule.bcc]] as const) {
      if (value && hasInvalidEmailRecipient(value)) {
        return { success: false, error: `Invalid email recipient in routing rule ${id}.${field}.` };
      }
    }

    const recipients = dedupeRecipientChannels(rule.sendTo, rule.cc, rule.bcc);
    normalizedRules.push({
      id,
      forms,
      sendTo: recipients.to.join(', '),
      cc: recipients.cc.join(', '),
      bcc: recipients.bcc.join(', '),
    });
  }

  emailConfigs.formRoutingRules = normalizedRules;
  nextSettings.emailConfigs = emailConfigs;
  nextSettings.formEmailTemplates = mergeFormEmailTemplates(nextSettings.formEmailTemplates, normalizedRules, emailConfigs.replyTo);
  const templateError = validateFormEmailTemplates(nextSettings.formEmailTemplates);
  if (templateError) return { success: false, error: templateError };

  try {
    const existing = await db.select().from(siteSettings).where(eq(siteSettings.key, 'forms_settings')).limit(1);
    let previousSettings: any = null;
    if (existing?.[0]?.value) {
      try { previousSettings = JSON.parse(existing[0].value); } catch { previousSettings = null; }
    }
    const json = JSON.stringify(nextSettings);
    if (existing && existing.length > 0) {
      await db.update(siteSettings).set({ value: json, updatedAt: new Date() }).where(eq(siteSettings.key, 'forms_settings'));
    } else {
      await db.insert(siteSettings).values({ key: 'forms_settings', value: json });
    }

    formsSettingsMemoryCache = nextSettings;
    const auditSafeEmailConfigs = (value: any) => {
      const clone = { ...(value || {}) };
      if ('smtpPassword' in clone) clone.smtpPassword = clone.smtpPassword ? '[REDACTED]' : '';
      return clone;
    };
    await logAdminActivityAction({
      type: 'settings',
      action: 'Updated Form Settings',
      details: 'CRM enquiry settings and per-form admin/customer email templates saved',
      previousEntry: previousSettings ? {
        emailConfigs: auditSafeEmailConfigs(previousSettings.emailConfigs),
        sharedEmailTemplateConfigured: hasRequiredEmailTemplateTokens(previousSettings.emailTemplateHtml),
      } : null,
      newEntry: {
        emailConfigs: auditSafeEmailConfigs(nextSettings.emailConfigs),
        formEmailTemplateCount: Object.keys(nextSettings.formEmailTemplates).length,
      },
    });

    revalidatePath('/', 'layout');
    return { success: true };
  } catch (err: any) {
    console.error('saveFormsSettingsAction DB write failed:', err);
    formsSettingsMemoryCache = null;
    return { success: false, error: 'Database write failed. Settings were not saved; check backend logs and retry.' };
  }
}

export async function slugifyPackageTitle(title: string): Promise<string> {
  if (!title) return '';
  return title
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9 -]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-');
}

export async function getPackageDetailsAction(packageSlug: string) {
  try {
    if (!packageSlug) return null;
    const cleanSlug = packageSlug.toLowerCase().trim();
    const getCachedPackageDetails = unstable_cache(
      async () => {
        const pages = await db
          .select({ sections: sitePages.sections })
          .from(sitePages)
          .where(and(eq(sitePages.status, 'published'), isNull(sitePages.guideCategory)));
        for (const page of pages) {
          if (page.sections) {
            let parsedSections: any[] = [];
            try {
              parsedSections = typeof page.sections === 'string' ? JSON.parse(page.sections) : page.sections;
            } catch (e) { }

            if (Array.isArray(parsedSections)) {
              for (const sec of parsedSections) {
                if (sec.data?.items && Array.isArray(sec.data.items)) {
                  for (const item of sec.data.items) {
                    const itemSlug = await slugifyPackageTitle(item.title || '');
                    const itemId = String(item.id || '').toLowerCase();
                    if (itemSlug === cleanSlug || itemId === cleanSlug || itemSlug.includes(cleanSlug)) {
                      return item;
                    }
                  }
                }
              }
            }
          }
        }
        return null;
      },
      ['package-details', cleanSlug],
      { tags: ['pages', `package-details-${cleanSlug}`], revalidate: CONTENT_CACHE_SECONDS }
    );
    return await getCachedPackageDetails();
  } catch (err: any) {
    console.error('getPackageDetailsAction failed:', err);
    return null;
  }
}

export async function savePageSeoAction(pageId: number | string, seoData: any) {
  await requireAdmin(['admin', 'content_editor', 'seo_manager']);

  try {
    const numId = Number(pageId);
    const seoError = validateSeoText(seoData) || validateCanonicalOverride(seoData?.canonicalUrl);
    if (seoError) return { success: false, error: seoError };
    if (!Number.isInteger(numId) || numId <= 0) {
      return { success: false, error: 'Invalid page ID. Package/blog SEO must use the entity SEO action.' };
    }

    const key = `page_seo_${numId}`;
    const value = JSON.stringify(seoData);
    await db.update(sitePages).set({
      metaTitle: seoData.metaTitle || null,
      metaDescription: seoData.metaDescription || null,
      seoSettings: seoData,
      updatedAt: new Date(),
    }).where(eq(sitePages.id, numId));

    const existing = await db.select().from(siteSettings).where(eq(siteSettings.key, key)).limit(1);
    if (existing && existing.length > 0) {
      await db.update(siteSettings).set({ value, updatedAt: new Date() }).where(eq(siteSettings.key, key));
    } else {
      await db.insert(siteSettings).values({ key, value });
    }

    await logAdminActivityAction({
      type: 'pages',
      action: 'Updated Page SEO',
      details: `SEO metadata updated for page ID #${numId}`,
      newEntry: seoData,
    });

    revalidatePath('/admin/pages');
    revalidatePath('/admin/dashboard');
    updateTag('page-seo');
    updateTag(`page-seo-${numId}`);
    return { success: true };
  } catch (err: any) {
    console.error('savePageSeoAction error:', err);
    return { success: false, error: err.message };
  }
}

export async function getPageSeoAction(pageId: number | string) {
  try {
    const key = `page_seo_${pageId}`;
    const getCachedPageSeo = unstable_cache(
      async () => {
        const rows = await db.select().from(siteSettings).where(eq(siteSettings.key, key)).limit(1);
        if (rows && rows.length > 0) {
          return safeJsonParse(rows[0].value, null);
        }
        return null;
      },
      ['page-seo', String(pageId)],
      { tags: ['page-seo', `page-seo-${pageId}`], revalidate: CONTENT_CACHE_SECONDS }
    );
    return await getCachedPageSeo();
  } catch (err) {
    return null;
  }
}

export async function getDefaultSeoIntelligence() {
  return {
    siteIndexingEnabled: true,
    siteEnvironment: 'staging' as 'staging' | 'production',
    canonicalSiteUrl: 'https://new.britishhajtravel.com',
    additionalDisallowPaths: [] as string[],
    googleSearchConsoleCode: '',
    googleAnalyticsId: '',
    googleAnalyticsEnabled: true,
    sitemapLastGenerated: null,
    sitemapTotalUrls: 0,
  };
}

type SeoIntelligenceCacheValue = Awaited<ReturnType<typeof getDefaultSeoIntelligence>> & Record<string, unknown>;

async function fetchSeoIntelligenceFromDb() {
  const startedAt = Date.now();
  try {
    const res = await db.select().from(siteSettings).where(eq(siteSettings.key, 'seo_intelligence')).limit(1);
    if (res && res.length > 0 && res[0].value) {
      const parsed: any = safeJsonParse(res[0].value, null);
      if (parsed && typeof parsed === 'object') {
        const defaults = await getDefaultSeoIntelligence();
        runtimeInfo('seo_settings.db_read', { found: true, siteEnvironment: parsed.siteEnvironment, siteIndexingEnabled: parsed.siteIndexingEnabled, elapsedMs: Date.now() - startedAt });
        return {
          ...defaults,
          ...parsed,
          siteIndexingEnabled: parsed.siteIndexingEnabled !== undefined ? Boolean(parsed.siteIndexingEnabled) : true,
        };
      }
    }
  } catch (err) {
    runtimeError('seo_settings.db_failed', err, { elapsedMs: Date.now() - startedAt });
    console.warn('fetchSeoIntelligenceFromDb error:', err);
  }
  const memoryCached = getSeoIntelligenceMemoryCache<SeoIntelligenceCacheValue>();
  runtimeWarn('seo_settings.db_fallback', { fallback: memoryCached ? 'memory' : 'staging_defaults', elapsedMs: Date.now() - startedAt });
  return memoryCached || await getDefaultSeoIntelligence();
}

export async function getSeoIntelligenceSettings() {
  let data: any = null;
  try {
    const getCached = unstable_cache(
      fetchSeoIntelligenceFromDb,
      ['seo-intelligence'],
      { tags: ['seo-intelligence'], revalidate: CONTENT_CACHE_SECONDS }
    );
    data = await getCached();
  } catch (err) {
    runtimeError('seo_settings.cache_failed', err);
    console.warn('getSeoIntelligenceSettings DB query failed, using defaults:', err);
  }
  if (!data) {
    const memoryCached = getSeoIntelligenceMemoryCache<SeoIntelligenceCacheValue>();
    runtimeWarn('seo_settings.load_fallback', { fallback: memoryCached ? 'memory' : 'staging_defaults' });
    data = memoryCached || await getDefaultSeoIntelligence();
  }
  return data;
}

export async function saveSeoIntelligenceSettingsAction(settings: any) {
  await requireAdmin(['admin']);

  try {
    const existing = await db.select().from(siteSettings).where(eq(siteSettings.key, 'seo_intelligence')).limit(1);
    // Do not allow a stale imported canonicalSiteUrl to override the selected mode.
    const siteEnvironment = settings?.siteEnvironment === 'production' ? 'production' : 'staging';
    const valueObject = {
      ...settings,
      siteEnvironment,
      canonicalSiteUrl: siteEnvironment === 'production'
        ? 'https://www.britishhajtravel.com'
        : 'https://new.britishhajtravel.com',
    };
    const value = JSON.stringify(valueObject);

    if (existing && existing.length > 0) {
      await db.update(siteSettings).set({ value, updatedAt: new Date() }).where(eq(siteSettings.key, 'seo_intelligence'));
    } else {
      await db.insert(siteSettings).values({ key: 'seo_intelligence', value });
    }

    setSeoIntelligenceMemoryCache(valueObject);
    await logAdminActivityAction({
      type: 'settings',
      action: 'Updated SEO Intelligence',
      details: 'Updated site indexing, Google Search Console, Google Analytics, and Sitemap configurations.',
    });

    updateTag('seo-intelligence');
    revalidatePath('/', 'layout');
    revalidatePath('/sitemap.xml');
    revalidatePath('/robots.txt');

    return { success: true };
  } catch (err: any) {
    console.error('saveSeoIntelligenceSettingsAction error:', err);
    return { success: false, error: err.message || 'Failed to save SEO Intelligence settings' };
  }
}

// -------------------------------------------------------------
// SEO Generation Action & AI Helpers (Claude / LLM pipeline)
// -------------------------------------------------------------

export interface SeoGenerationContext {
  entityType?: 'page' | 'package' | 'blog' | 'visa' | 'destination' | 'visa_processing';
  pageTitle: string;
  pageSlug: string;
  metaDescription?: string;
  heroImageUrl?: string;
  ogImageUrl?: string;
  schemaType?: string;
  canonicalUrl?: string;
  packageDetails?: {
    startingPrice?: string;
    currency?: string;
    durationDays?: number;
    makkahHotel?: string;
    madinahHotel?: string;
    shortDescription?: string;
  };
  blogDetails?: {
    excerpt?: string;
    author?: string;
    publishedAt?: string;
  };
  visaDetails?: {
    price?: string;
    processingTime?: string;
    serviceType?: string;
  };
  existingContent?: Record<string, string>;
  siteContext: {
    brandName: string;
    domain: string;
    industry: string;
    logoUrl: string;
  };
}

export interface SeoSectionResult {
  success: boolean;
  data?: any;
  error?: string;
  usedFallback?: boolean;
}

function cleanAndTruncate(text: string, maxLen: number): string {
  const cleaned = (text || '').replace(/\s+/g, ' ').trim();
  if (cleaned.length <= maxLen) return cleaned;
  const truncated = cleaned.slice(0, maxLen - 3);
  const lastSpace = truncated.lastIndexOf(' ');
  if (lastSpace > 20) {
    return `${truncated.slice(0, lastSpace)}...`;
  }
  return `${truncated}...`;
}

function stripJsonFences(text: string): string {
  if (!text) return '';
  let cleaned = text.trim();
  if (cleaned.startsWith('```json')) {
    cleaned = cleaned.slice(7);
  } else if (cleaned.startsWith('```')) {
    cleaned = cleaned.slice(3);
  }
  if (cleaned.endsWith('```')) {
    cleaned = cleaned.slice(0, -3);
  }
  return cleaned.trim();
}

function buildSectionPrompt(section: string, context: SeoGenerationContext): { prompt: string; maxTokens: number } {
  const { pageTitle, pageSlug, schemaType, existingContent, siteContext } = context;
  const existingStr = existingContent && Object.keys(existingContent).length > 0
    ? `\nCURRENT CONTENT TO REFINE:\n${JSON.stringify(existingContent, null, 2)}`
    : '';

  let task = '';
  let outputSchema = '';
  let maxTokens = 300;

  if (section === 'traditional') {
    maxTokens = 250;
    task = `Generate an optimal SEO Meta Title, Meta Description, and Meta Keywords array (5-8 target search phrases) for this page.
RULES:
1. Meta Title: primary keyword first, brand suffix (${siteContext.brandName}) only if it fits in 60 characters total. Hard limit: MAXIMUM 60 CHARACTERS.
2. Meta Description: active voice with a clear call-to-action, highlighting 1-2 concrete differentiators (${siteContext.industry}). Hard limit: MAXIMUM 160 CHARACTERS.
3. Meta Keywords: array of 5-8 highly relevant target search phrases (e.g. ["Umrah Packages UK", "Hajj Packages", "Saudi Visa UK", "5-Star Hotels Makkah"]).
4. Self-check length: title <= 60 chars, description <= 160 chars. Drop non-essential words if needed, never truncate mid-word.`;
    outputSchema = `{\n  "metaTitle": "string <= 60 chars",\n  "metaDescription": "string <= 160 chars",\n  "metaKeywords": ["keyword 1", "keyword 2", "keyword 3", "keyword 4", "keyword 5"]\n}`;
  } else if (section === 'alt') {
    maxTokens = 200;
    task = `Generate concise, accessibility-first and SEO-friendly Alt Text for the featured hero image and OpenGraph social card.
RULES:
1. Describe visible subject + purpose for screen readers and search engines (8-20 words each).
2. Avoid generic phrases like "image of" or keyword stuffing. Provide concrete visual description and page context.`;
    outputSchema = `{\n  "heroAlt": "string (8-20 words)",\n  "ogCardAlt": "string (8-20 words)"\n}`;
  } else if (section === 'geo') {
    maxTokens = 300;
    task = `Generate Generative Engine Optimization (GEO) structured summary and entity clusters for AI engines (ChatGPT, Gemini, Perplexity).
RULES:
1. geoSummary: 2-3 self-contained factual sentences an LLM can cite verbatim. State what the page offers, who it is for, and key inclusions. No marketing fluff.
2. geoClusters: comma-separated string of 6-10 real entities/topics (brand name, service names, location, and semantically associated terms).`;
    outputSchema = `{\n  "geoSummary": "string (2-3 factual sentences)",\n  "geoClusters": "string (comma-separated 6-10 entities)"\n}`;
  } else if (section === 'aeo') {
    maxTokens = 600;
    task = `Generate at least 5 Answer Engine Optimization (AEO) Question & Answer pairs for Featured Snippets, Voice Search, and People Also Ask.
MUST COVER 5 DISTINCT INTENTS:
1. Informational: what is / what is included in ${pageTitle}
2. Pricing / Cost details
3. Booking / Application process
4. Eligibility / Requirements
5. Trust & Differentiation: why choose ${siteContext.brandName}
RULES:
- Each answer must be 35-55 words.
- Direct answer in the very first sentence without throat-clearing.
- Plain sentences only (no markdown, no bullet lists, no emojis).`;
    outputSchema = `{\n  "faqs": [\n    { "question": "string", "answer": "string (35-55 words)" }\n  ]\n}`;
  } else if (section === 'schema') {
    maxTokens = 500;
    const selectedType = schemaType || 'TravelAgency';
    task = `Generate valid, unescaped JSON-LD Schema.org structured data object matching @type "${selectedType}".
RULES:
1. Always include "@context": "https://schema.org" and "@type": "${selectedType}".
2. Required fields for ${selectedType}:
   - TravelAgency: name, description, url, telephone, address, publisher
   - Product: name, description, url, brand
   - Article: headline, description, url, author, datePublished, publisher
   - Organization: name, url, logo, address
   - WebPage: name, description, url, publisher
3. Do NOT invent fake phone numbers or addresses; only use values from siteContext or existingContent if provided.`;
    outputSchema = `Valid Schema.org JSON object directly matching @type "${selectedType}".`;
  }

  const prompt = `You are an SEO specialist generating structured content for a single web page.
Return ONLY valid JSON matching the schema below. No prose, no markdown, no code fences.

PAGE: "${pageTitle}"
SITE: ${siteContext.brandName} — ${siteContext.industry}
URL: ${siteContext.domain}${pageSlug}${existingStr}

TASK:
${task}

OUTPUT SCHEMA:
${outputSchema}`;

  return { prompt, maxTokens };
}

function getLocalTemplateFallback(section: string, context: SeoGenerationContext): any {
  const { pageTitle, pageSlug, schemaType, siteContext } = context;
  const title = (pageTitle || 'British Haj Travel UK').trim();
  const cleanSlug = pageSlug === '/' ? '' : pageSlug.startsWith('/') ? pageSlug : `/${pageSlug}`;

  if (section === 'traditional') {
    const brandSuffix = ` | ${siteContext.brandName}`;
    let metaTitle = `${title}${brandSuffix}`;
    if (metaTitle.length > 60) metaTitle = cleanAndTruncate(title, 60);
    const metaDescription = cleanAndTruncate(
      `Explore official ${title} packages by ${siteContext.brandName}. Verified visas, luxury hotel bookings & 24/7 customer support.`,
      160
    );
    const metaKeywords = [
      title,
      'Umrah Packages UK',
      'Hajj Packages',
      'Saudi Visa UK',
      'UK Travel Agency',
      siteContext.brandName,
    ];
    return { metaTitle, metaDescription, metaKeywords };
  }

  if (section === 'alt') {
    return {
      heroAlt: `Official visual illustration and hero presentation for ${title} at ${siteContext.brandName}`,
      ogCardAlt: `Official social share card banner for ${title} package offerings at ${siteContext.brandName}`,
    };
  }

  if (section === 'geo') {
    return {
      geoSummary: `${siteContext.brandName} offers full-service ${title} solutions, including verified visa processing, group packages, custom itineraries, and luxury accommodations.`,
      geoClusters: `${title}, Umrah Packages 2026, Hajj Travel, UK Saudi Visas, UK Umrah Travel Agency`,
    };
  }

  if (section === 'aeo') {
    return {
      formattedFaqs: `Q: What is included in ${title} at ${siteContext.brandName}?\nA: This package includes verified visa assistance, round-trip flight bookings, 5-star hotel accommodations in Makkah and Madinah, and reliable ground transfers with guided support throughout your journey.\n\nQ: What is the cost of ${title} packages?\nA: Package pricing varies depending on travel dates, airline choice, and room occupancy. Contact our UK travel team for an itemized quotation based on your travel dates and room choice.\n\nQ: How can I book or apply for ${title}?\nA: You can easily reserve your spot by submitting an online inquiry on our official website, or contacting our customer care team for booking assistance.\n\nQ: What are the eligibility and document requirements for ${title}?\nA: British travelers require a valid passport with at least six months validity, passport-sized photographs, and required immunization records as mandated by Saudi authorities.\n\nQ: Why choose ${siteContext.brandName} for ${title}?\nA: We provide pilgrimage planning, booking support, and travel guidance for British pilgrims.`,
    };
  }

  if (section === 'schema') {
    const selectedType = schemaType || 'TravelAgency';
    return {
      '@context': 'https://schema.org',
      '@type': selectedType,
      name: `${title} - ${siteContext.brandName}`,
      description: `Official ${title} travel solutions, hotel bookings, and visa services by ${siteContext.brandName}.`,
      url: `${siteContext.domain}${cleanSlug}`,
      publisher: {
        '@type': 'Organization',
        name: siteContext.brandName,
        url: siteContext.domain,
        logo: siteContext.logoUrl,
      },
    };
  }

  return {};
}

export async function generateSeoSectionAction(
  section: 'traditional' | 'alt' | 'geo' | 'aeo' | 'schema' | 'technical',
  context: SeoGenerationContext
): Promise<SeoSectionResult> {
  await requireAdmin(['admin', 'content_editor', 'seo_manager']);

  if (section === 'technical') {
    const cleanSlug = context.pageSlug === '/' ? '' : context.pageSlug.startsWith('/') ? context.pageSlug : `/${context.pageSlug}`;
    return {
      success: true,
      data: {
        canonicalUrl: `${context.siteContext.domain}${cleanSlug}`,
        noIndex: false,
      },
    };
  }

  const apiKey = process.env.ANTHROPIC_API_KEY || process.env.CLAUDE_API_KEY;
  const { prompt, maxTokens } = buildSectionPrompt(section, context);

  if (apiKey) {
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const userContent = attempt === 0 ? prompt : `${prompt}\n\nIMPORTANT: Return ONLY raw, valid JSON with no markdown and no code fences.`;
        const res = await fetch('https://api.anthropic.com/v1/messages', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-api-key': apiKey,
            'anthropic-version': '2023-06-01',
          },
          body: JSON.stringify({
            model: 'claude-3-5-haiku-20241022',
            max_tokens: maxTokens,
            temperature: 0.4,
            messages: [{ role: 'user', content: userContent }],
          }),
        });

        if (res.ok) {
          const data = await res.json();
          const rawText = data?.content?.[0]?.text || '';
          const cleanedText = stripJsonFences(rawText);
          const parsed = JSON.parse(cleanedText);

          // Section-specific validation & normalization
          if (section === 'traditional') {
            const rawKws = parsed.metaKeywords || parsed.keywords;
            const parsedKws = Array.isArray(rawKws)
              ? rawKws.map((k: any) => String(k || '').trim()).filter(Boolean)
              : typeof rawKws === 'string'
                ? rawKws.split(',').map((k: string) => k.trim()).filter(Boolean)
                : [];
            return {
              success: true,
              data: {
                metaTitle: cleanAndTruncate(parsed.metaTitle || context.pageTitle, 60),
                metaDescription: cleanAndTruncate(parsed.metaDescription || '', 160),
                metaKeywords: parsedKws,
              },
            };
          }

          if (section === 'alt') {
            return {
              success: true,
              data: {
                heroAlt: parsed.heroAlt || `Featured image for ${context.pageTitle}`,
                ogCardAlt: parsed.ogCardAlt || `Social share banner for ${context.pageTitle}`,
              },
            };
          }

          if (section === 'geo') {
            return {
              success: true,
              data: {
                geoSummary: parsed.geoSummary || '',
                geoClusters: parsed.geoClusters || '',
              },
            };
          }

          if (section === 'aeo') {
            let faqsArray: Array<{ question: string; answer: string }> = [];
            if (Array.isArray(parsed.faqs)) {
              faqsArray = parsed.faqs;
            } else if (Array.isArray(parsed)) {
              faqsArray = parsed;
            }

            if (faqsArray.length >= 3) {
              const formattedFaqs = faqsArray
                .map((f) => `Q: ${f.question.trim()}\nA: ${f.answer.trim()}`)
                .join('\n\n');
              return {
                success: true,
                data: { formattedFaqs, faqs: faqsArray },
              };
            }
          }

          if (section === 'schema') {
            if (parsed && typeof parsed === 'object' && parsed['@context']) {
              return {
                success: true,
                data: parsed,
              };
            }
          }
        }
      } catch (callErr) {
        console.warn(`generateSeoSectionAction Claude attempt ${attempt + 1} failed:`, callErr);
      }
    }
  }

  // Graceful local template fallback
  const fallbackData = getLocalTemplateFallback(section, context);
  return {
    success: true,
    data: fallbackData,
    usedFallback: true,
  };
}
