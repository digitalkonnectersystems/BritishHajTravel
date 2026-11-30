import 'server-only';
import { db } from '@/db';
import { redirectRules, sitePages, packages, blogPosts, destinations, visaProcessing } from '@/db/schema';
import { and, eq, isNull, ne, or, sql } from 'drizzle-orm';
import { isExternalHttpUrl, normalizeRedirectPath, validRedirectRule, validRedirectPath } from './redirectPolicy';

// Dedicated routes take precedence over redirect rules, even if their CMS data is absent.
const dedicatedPaths = new Set(['/', '/about', '/airlines', '/flights', '/contact', '/blogs', '/destinations', '/hotels', '/hajj', '/hajj/packages', '/hajj-packages', '/umrah/packages', '/saudi-visa', '/nusuk-umrah-guide', '/ramadan-umrah-2027', '/deluxe-hajj-2027', '/economy-hajj-2027', '/august-umrah-packages-2026', '/october-umrah-packages-2026', '/december-umrah-packages-2026', '/march-umrah-packages-2026', '/feed', '/feed.xml', '/robots.txt', '/sitemap.xml', '/sitemap-blog.xml', '/sitemap-guides.xml', '/sitemap-hajj.xml', '/sitemap-pages.xml', '/sitemap-umrah.xml', '/sitemap-visa.xml']);
export async function isOccupiedLivePath(path: string): Promise<boolean> {
  if (dedicatedPaths.has(path) || /^\/blogs\/[^/]+$/.test(path)) return true;
  const slug = path.slice(1);
  if (/^package\/[^/]+$/.test(slug)) {
    const packageSlug = slug.slice(8);
    const [pkg] = await db.select({ id: packages.id }).from(packages).where(and(eq(packages.slug, packageSlug), ne(packages.status, 'draft'))).limit(1);
    if (pkg) return true;
    const cmsPages = await db.select({ sections: sitePages.sections }).from(sitePages).where(and(eq(sitePages.status, 'published'), isNull(sitePages.guideCategory)));
    const clean = packageSlug.toLowerCase().trim();
    for (const page of cmsPages) {
      let sections: unknown;
      try { sections = typeof page.sections === 'string' ? JSON.parse(page.sections) : page.sections; } catch { continue; }
      if (!Array.isArray(sections)) continue;
      for (const section of sections) {
        if (!Array.isArray(section?.data?.items)) continue;
        for (const item of section.data.items) {
          const slug = String(item?.title || '').toLowerCase().trim().replace(/[^a-z0-9 -]/g, '').replace(/\s+/g, '-').replace(/-+/g, '-');
          if (slug === clean || String(item?.id || '').toLowerCase() === clean || slug.includes(clean)) return true;
        }
      }
    }
    return false;
  }
  if (/^destinations\/[^/]+$/.test(slug)) {
    const [row] = await db.select({ id: destinations.id }).from(destinations).where(and(eq(destinations.slug, slug.slice(13)), eq(destinations.status, 'published'))).limit(1);
    return Boolean(row);
  }
  if (/^visa-processing\/[^/]+$/.test(slug)) {
    const [row] = await db.select({ id: visaProcessing.id }).from(visaProcessing)
      .where(and(or(eq(visaProcessing.slug, path), eq(visaProcessing.slug, slug.slice(16))), eq(visaProcessing.status, 'published'))).limit(1);
    return Boolean(row);
  }
  const [page] = await db.select({ status: sitePages.status }).from(sitePages).where(eq(sitePages.slug, path)).limit(1);
  if (page?.status === 'published') return true;
  if (slug && !slug.includes('/')) {
    const [blog] = await db.select({ id: blogPosts.id }).from(blogPosts).where(and(eq(blogPosts.slug, slug), eq(blogPosts.isPublished, true))).limit(1);
    if (blog) return true;
    const [pkg] = await db.select({ id: packages.id }).from(packages).where(and(eq(packages.slug, slug), ne(packages.status, 'draft'))).limit(1);
    return Boolean(pkg);
  }
  return false;
}
export async function isFinalLiveDestination(path: string) {
  if (isExternalHttpUrl(path)) return true;
  // These framework aliases themselves redirect; use their canonical target.
  return path !== '/airlines' && !/^\/blogs\/[^/]+$/.test(path) && await isOccupiedLivePath(path);
}
export async function getRedirectForRequest(path: string) {
  if (!validRedirectPath(path)) return null;
  const source = normalizeRedirectPath(path);
  if (dedicatedPaths.has(source) || /^\/blogs\/[^/]+$/.test(source)) return null;
  const [rule] = await db.select().from(redirectRules).where(and(eq(redirectRules.sourcePath, source), eq(redirectRules.status, 'active'), isNull(redirectRules.deletedAt))).limit(1);
  if (!rule || !validRedirectRule(source, rule.destinationPath, rule.httpCode) || await isOccupiedLivePath(source)) return null;
  if (!isExternalHttpUrl(rule.destinationPath)) {
    const next = await db.select({ id: redirectRules.id }).from(redirectRules).where(and(eq(redirectRules.sourcePath, rule.destinationPath), eq(redirectRules.status, 'active'), isNull(redirectRules.deletedAt))).limit(1);
    if (next.length) return null;
  }
  if (!(await isFinalLiveDestination(rule.destinationPath))) return null;
  db.update(redirectRules)
    .set({ hits: sql`${redirectRules.hits} + 1`, lastHitAt: new Date() })
    .where(eq(redirectRules.id, rule.id))
    .catch(() => {});
  return rule;
}
