'use server';

import { requireAdmin } from '@/lib/requireAdmin';

import { db } from '@/db';
import { blogPosts, packageCategories, siteSettings } from '@/db/schema';
import { eq, desc, ne, and, inArray } from 'drizzle-orm';
import { revalidatePath, updateTag, unstable_cache } from 'next/cache';
import { logAdminActivityAction } from '@/actions/activityActions';
import { normalizeBlogFaqs, validateBlogFaqs, type BlogFaqSection } from '@/lib/blogFaq';
import { ENQUIRY_FORM_CATALOG } from '@/lib/formEnquiryCatalog';
import { normalizeBlogSections, type BlogContentSection } from '@/lib/blogSections';

// ─── Auto-slugify title ────────────────────────────────────────────────────
export async function slugifyBlogTitle(title: string): Promise<string> {
  return title
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9 -]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-');
}

// ─── GET ALL BLOGS ─────────────────────────────────────────────────────────
export async function getBlogsList(publishedOnly = false) {
  if (!publishedOnly) await requireAdmin();

  try {
    const sortWithOrderedIds = async (list: any[]) => {
      try {
        const orderSetting = await db.select().from(siteSettings).where(eq(siteSettings.key, 'ordered_blogs')).limit(1);
        let orderIds: number[] = [];
        if (orderSetting && orderSetting.length > 0) {
          try {
            orderIds = JSON.parse(orderSetting[0].value);
          } catch (e) { }
        }
        if (Array.isArray(orderIds) && orderIds.length > 0) {
          const orderMap = new Map(orderIds.map((id, index) => [id, index]));
          list.sort((a, b) => {
            const orderA = orderMap.has(a.id) ? (orderMap.get(a.id) as number) : 9999;
            const orderB = orderMap.has(b.id) ? (orderMap.get(b.id) as number) : 9999;
            return orderA - orderB;
          });
        }
      } catch (e) {
        console.warn('Blog order sorting failed:', e);
      }
      return list;
    };

    if (publishedOnly) {
      const getCachedPublishedBlogs = unstable_cache(
        async () => {
          const rows = await db
            .select({
              id: blogPosts.id,
              title: blogPosts.title,
              slug: blogPosts.slug,
              excerpt: blogPosts.excerpt,
              featuredImage: blogPosts.featuredImage,
              category: blogPosts.category,
              authorName: blogPosts.authorName,
              isPublished: blogPosts.isPublished,
              publishedAt: blogPosts.publishedAt,
              createdAt: blogPosts.createdAt,
              updatedAt: blogPosts.updatedAt,
            })
            .from(blogPosts)
            .where(eq(blogPosts.isPublished, true))
            .orderBy(
              desc(blogPosts.publishedAt),
              desc(blogPosts.createdAt)
            );

          return rows;
        },
        ['published-blogs'],
        { tags: ['blogs'], revalidate: 300 }
      );

      return await getCachedPublishedBlogs();
    }

    const rows = await db
      .select()
      .from(blogPosts)
      .orderBy(desc(blogPosts.createdAt));
    return await sortWithOrderedIds(rows);
  } catch (err) {
    console.error('getBlogsList DB error:', err);
    throw new Error('Failed to fetch blogs from database');
  }
}

// ─── GET LATEST BLOGS FOR HOMEPAGE ─────────────────────────────────────────
export async function getLatestBlogs(limit = 3) {
  try {
    const safeLimit = Math.max(1, Math.min(Number(limit) || 3, 12));

    const getCachedLatestBlogs = unstable_cache(
      async () => {
        const rows = await db
          .select({
            id: blogPosts.id,
            title: blogPosts.title,
            slug: blogPosts.slug,
            excerpt: blogPosts.excerpt,
            featuredImage: blogPosts.featuredImage,
            category: blogPosts.category,
            authorName: blogPosts.authorName,
            isPublished: blogPosts.isPublished,
            publishedAt: blogPosts.publishedAt,
            createdAt: blogPosts.createdAt,
            updatedAt: blogPosts.updatedAt,
          })
          .from(blogPosts)
          .where(eq(blogPosts.isPublished, true))
          .orderBy(
            desc(blogPosts.publishedAt),
            desc(blogPosts.createdAt)
          )
          .limit(safeLimit);

        return rows;
      },
      ['latest-published-blogs', String(safeLimit)],
      {
        tags: ['blogs'],
        revalidate: 300,
      }
    );

    return await getCachedLatestBlogs();
  } catch (err) {
    console.error('getLatestBlogs DB error:', err);
    return [];
  }
}

// ─── UPDATE BLOG ORDER ─────────────────────────────────────────────────────
export async function updateBlogOrderAction(orderedIds: number[]) {
  await requireAdmin(['admin', 'content_editor', 'seo_manager']);

  try {
    const existing = await db.select().from(siteSettings).where(eq(siteSettings.key, 'ordered_blogs')).limit(1);
    if (existing && existing.length > 0) {
      await db.update(siteSettings).set({ value: JSON.stringify(orderedIds), updatedAt: new Date() }).where(eq(siteSettings.key, 'ordered_blogs'));
    } else {
      await db.insert(siteSettings).values({ key: 'ordered_blogs', value: JSON.stringify(orderedIds) });
    }

    // Log Activity
    await logAdminActivityAction({
      type: 'pages',
      action: 'Reordered Blog Posts',
      details: `Updated sequence for ${orderedIds.length} blog articles`,
    });

    revalidatePath('/blogs');
    revalidatePath('/admin/blogs');
    updateTag('blogs');
    return { success: true };
  } catch (err: any) {
    console.warn('updateBlogOrderAction error:', err);
    revalidatePath('/blogs');
    revalidatePath('/admin/blogs');
    updateTag('blogs');
    return { success: false, error: err.message || 'Failed to update blog order' };
  }
}

// ─── GET SINGLE BLOG BY SLUG ───────────────────────────────────────────────
export async function getBlogBySlug(slug: string) {
  try {
    const getCachedBlog = unstable_cache(
      async () => {
        const rows = await db
          .select()
          .from(blogPosts)
          .where(and(eq(blogPosts.slug, slug), eq(blogPosts.isPublished, true)))
          .limit(1);
        return rows.length > 0 ? rows[0] : null;
      },
      ['blog-by-slug', slug],
      { tags: ['blogs', `blog-${slug}`], revalidate: 300 }
    );
    return await getCachedBlog();
  } catch (err) {
    console.error('getBlogBySlug DB error:', err);
    throw new Error('Failed to fetch blog by slug');
  }
}

// ─── GET SINGLE BLOG BY ID ─────────────────────────────────────────────────
export async function getBlogById(id: number) {
  await requireAdmin();

  try {
    const rows = await db.select().from(blogPosts).where(eq(blogPosts.id, id)).limit(1);
    return rows.length > 0 ? rows[0] : null;
  } catch (err) {
    console.error('getBlogById DB error:', err);
    throw new Error('Failed to fetch blog by ID');
  }
}

// ─── SAVE BLOG (CREATE / UPDATE) ───────────────────────────────────────────
export interface BlogSavePayload {
  id?: number | null;
  title: string;
  slug: string;
  excerpt?: string | null;
  content: string;
  faqs?: BlogFaqSection | null;
  featuredImage?: string | null;
  category?: string;
  authorName?: string;
  isPublished?: boolean;
  publishedAt?: string | null; // ISO date string or null
  formKey?: string | null;
  showSidebarBookingForm?: boolean;
  showOtherArticles?: boolean;
  showUmrahPackages?: boolean;
  showHajjPackages?: boolean;
  umrahPackageCategoryId?: number | null;
  hajjPackageCategoryId?: number | null;
  sections?: BlogContentSection[] | null;
}

export async function saveBlogAction(data: BlogSavePayload) {
  await requireAdmin(['admin', 'content_editor', 'seo_manager']);

  const {
    id,
    title,
    slug,
    excerpt,
    content,
    faqs,
    featuredImage,
    category = 'Pilgrimage Guide',
    authorName = 'British Haj Travel Editorial',
    isPublished = true,
    publishedAt,
    formKey,
    showSidebarBookingForm,
    showOtherArticles,
    showUmrahPackages,
    showHajjPackages,
    umrahPackageCategoryId,
    hajjPackageCategoryId,
    sections,
  } = data;

  const validFormKeys = new Set<string>(ENQUIRY_FORM_CATALOG.map((form) => form.key));
  if (formKey != null && formKey !== '' && !validFormKeys.has(formKey)) {
    return { success: false, error: 'Select a valid form for this blog post.' };
  }
  const selectedFormKey = formKey || null;

  // No incomplete or duplicate FAQ may appear on the page or inside JSON-LD.
  const faqValidationError = faqs === undefined ? null : validateBlogFaqs(faqs);
  if (faqValidationError) return { success: false, error: faqValidationError };
  const cleanedFaqs = faqs === undefined ? undefined : normalizeBlogFaqs(faqs);
  const cleanedSections = sections === undefined ? undefined : normalizeBlogSections(sections);

  let parsedPublishedAt: Date | null = null;
  if (typeof publishedAt === 'string' && publishedAt.trim() !== '') {
    const d = new Date(publishedAt);
    if (!isNaN(d.getTime())) {
      parsedPublishedAt = d;
    }
  }

  try {
    const categorySelections = [
      ...(umrahPackageCategoryId !== undefined && umrahPackageCategoryId !== null
        ? [{ id: umrahPackageCategoryId, type: 'umrah' as const }]
        : []),
      ...(hajjPackageCategoryId !== undefined && hajjPackageCategoryId !== null
        ? [{ id: hajjPackageCategoryId, type: 'hajj' as const }]
        : []),
    ];
    if (categorySelections.some(({ id }) => !Number.isInteger(id) || id < 1)) {
      return { success: false, error: 'Select valid package categories for this blog post.' };
    }
    if (categorySelections.length > 0) {
      const categories = await db
        .select({ id: packageCategories.id, type: packageCategories.type })
        .from(packageCategories)
        .where(inArray(packageCategories.id, categorySelections.map(({ id }) => id)));
      if (categorySelections.some(({ id, type }) => !categories.some((category) => category.id === id && category.type === type))) {
        return { success: false, error: 'Select a category matching the package type.' };
      }
    }

    if (id) {
      const beforeRows = await db.select().from(blogPosts).where(eq(blogPosts.id, id)).limit(1);
      const previousEntry = beforeRows[0] || null;
      const updateData: any = {
        title,
        slug,
        excerpt: excerpt ?? null,
        content,
        featuredImage: featuredImage ?? null,
        category,
        authorName,
        formKey: selectedFormKey,
        isPublished,
        updatedAt: new Date(),
      };
      if (showSidebarBookingForm !== undefined) updateData.showSidebarBookingForm = showSidebarBookingForm;
      if (showOtherArticles !== undefined) updateData.showOtherArticles = showOtherArticles;
      if (showUmrahPackages !== undefined) updateData.showUmrahPackages = showUmrahPackages;
      if (showHajjPackages !== undefined) updateData.showHajjPackages = showHajjPackages;
      if (umrahPackageCategoryId !== undefined) updateData.umrahPackageCategoryId = umrahPackageCategoryId;
      if (hajjPackageCategoryId !== undefined) updateData.hajjPackageCategoryId = hajjPackageCategoryId;
      if (cleanedSections !== undefined) updateData.sections = JSON.stringify(cleanedSections);
      // Legacy callers that do not provide FAQs must not erase existing Q&As.
      if (cleanedFaqs !== undefined) updateData.faqs = cleanedFaqs;
      // Editing an existing blog without selecting a new date must not
      // silently replace its original publish date with today's date.
      updateData.publishedAt = parsedPublishedAt ?? previousEntry?.publishedAt ?? new Date();

      await db.update(blogPosts).set(updateData).where(eq(blogPosts.id, id));
      const afterRows = await db.select().from(blogPosts).where(eq(blogPosts.id, id)).limit(1);

      await logAdminActivityAction({
        type: 'blogs',
        action: 'Updated Blog Post',
        details: `Article: "${title}" (${category})`,
        previousEntry,
        newEntry: afterRows[0] || null,
      });

      revalidatePath('/blogs');
      revalidatePath(`/blogs/${slug}`);
      // Root-level blog details are the canonical published routes.
      revalidatePath(`/${slug}`);
      if (previousEntry?.slug && previousEntry.slug !== slug) {
        revalidatePath(`/${previousEntry.slug}`);
        updateTag(`blog-${previousEntry.slug}`);
      }
      revalidatePath('/admin/blogs');
      updateTag('blogs');
      updateTag(`blog-${slug}`);
      return { success: true, blogId: id };
    } else {
      const insertData: any = {
        title,
        slug,
        excerpt: excerpt ?? '',
        content: content ?? '',
        faqs: cleanedFaqs ?? normalizeBlogFaqs(null),
        featuredImage: featuredImage ?? null,
        category,
        authorName,
        formKey: selectedFormKey,
        showSidebarBookingForm: showSidebarBookingForm ?? true,
        showOtherArticles: showOtherArticles ?? true,
        showUmrahPackages: showUmrahPackages ?? true,
        showHajjPackages: showHajjPackages ?? true,
        umrahPackageCategoryId: umrahPackageCategoryId ?? null,
        hajjPackageCategoryId: hajjPackageCategoryId ?? null,
        sections: JSON.stringify(cleanedSections ?? normalizeBlogSections(null)),
        isPublished,
        // New blog: if the date picker is empty, save the current date.
        // Drizzle serializes Date into the existing published_at TIMESTAMP.
        publishedAt: parsedPublishedAt ?? new Date(),
      };

      let savedId: number | undefined;
      const inserted = await db.insert(blogPosts).values(insertData).$returningId();
      if (inserted && inserted.length > 0) {
        savedId = inserted[0].id;
      }

      // Log Activity
      await logAdminActivityAction({
        type: 'pages',
        action: 'Created Blog Post',
        details: `Created article: "${title}" (${category})`,
      });

      revalidatePath('/blogs');
      revalidatePath(`/${slug}`);
      revalidatePath('/admin/blogs');
      updateTag('blogs');
      updateTag(`blog-${slug}`);
      return { success: true, blogId: savedId };
    }
  } catch (err: any) {
    console.error('saveBlogAction error:', err);
    return { success: false, error: err.message || 'Failed to save blog post' };
  }
}

// ─── DELETE BLOG ───────────────────────────────────────────────────────────
export async function deleteBlogAction(id: number) {
  await requireAdmin(['admin', 'content_editor', 'seo_manager']);

  try {
    let blogTitle = `ID #${id}`;
    let deletedSlug: string | null = null;
    try {
      const found = await db.select().from(blogPosts).where(eq(blogPosts.id, id)).limit(1);
      if (found && found.length > 0) {
        blogTitle = `"${found[0].title}"`;
        deletedSlug = found[0].slug;
      }
    } catch (e) { }

    await db.delete(blogPosts).where(eq(blogPosts.id, id));

    // Log Activity
    await logAdminActivityAction({
      type: 'pages',
      action: 'Deleted Blog Post',
      details: `Removed blog article: ${blogTitle}`,
    });

    if (deletedSlug) {
      revalidatePath(`/${deletedSlug}`);
      updateTag(`blog-${deletedSlug}`);
    }
    revalidatePath('/blogs');
    revalidatePath('/admin/blogs');
    updateTag('blogs');
    return { success: true };
  } catch (err: any) {
    console.error('deleteBlogAction DB error:', err);
    return { success: false, error: err.message || 'Failed to delete blog' };
  }
}

export async function toggleBlogPublicationAction(id: number, isPublished: boolean) {
  await requireAdmin(['admin', 'content_editor', 'seo_manager']);

  try {
    const previousEntry = (await db.select().from(blogPosts).where(eq(blogPosts.id, id)).limit(1))[0];
    if (!previousEntry) return { success: false, error: 'Blog post not found.' };

    await db.update(blogPosts).set({ isPublished, updatedAt: new Date() }).where(eq(blogPosts.id, id));
    const newEntry = { ...previousEntry, isPublished, updatedAt: new Date() };
    await logAdminActivityAction({
      type: 'blogs',
      action: isPublished ? 'Published Blog Post' : 'Unpublished Blog Post',
      details: `${isPublished ? 'Published' : 'Unpublished'} blog post "${previousEntry.title}"`,
      previousEntry,
      newEntry,
    });

    revalidatePath('/blogs');
    revalidatePath('/admin/blogs');
    updateTag('blogs');
    if (previousEntry.slug) {
      revalidatePath(`/blogs/${previousEntry.slug}`);
      revalidatePath(`/${previousEntry.slug}`);
      updateTag(`blog-${previousEntry.slug}`);
    }
    return { success: true };
  } catch (err) {
    console.error('toggleBlogPublicationAction error:', err);
    return { success: false, error: err instanceof Error ? err.message : 'Failed to update blog visibility.' };
  }
}

export async function duplicateBlogAction(id: number) {
  await requireAdmin(['admin', 'content_editor', 'seo_manager']);

  try {
    const source = (await db.select().from(blogPosts).where(eq(blogPosts.id, id)).limit(1))[0];
    if (!source) return { success: false, error: 'Blog post not found.' };

    const copySuffix = ' (Copy)';
    const title = `${source.title.slice(0, 255 - copySuffix.length)}${copySuffix}`;
    const baseSlug = (await slugifyBlogTitle(source.slug || source.title)).slice(0, 120) || 'blog';
    let slug = `${baseSlug}-copy`;
    let suffix = 2;
    while ((await db.select({ id: blogPosts.id }).from(blogPosts).where(eq(blogPosts.slug, slug)).limit(1)).length > 0) {
      const ending = `-copy-${suffix++}`;
      slug = `${baseSlug.slice(0, 128 - ending.length)}${ending}`;
    }

    const content = { ...source };
    delete (content as { id?: number }).id;
    const inserted = await db.insert(blogPosts).values({
      ...content,
      title,
      slug,
      isPublished: false,
      createdAt: new Date(),
      updatedAt: new Date(),
    }).$returningId();
    const duplicate = inserted[0]?.id
      ? (await db.select().from(blogPosts).where(eq(blogPosts.id, inserted[0].id)).limit(1))[0]
      : null;

    await logAdminActivityAction({
      type: 'blogs',
      action: 'Duplicated Blog Post',
      details: `Duplicated blog post "${source.title}" as "${title}"`,
      previousEntry: source,
      newEntry: duplicate,
    });
    revalidatePath('/blogs');
    revalidatePath(`/blogs/${slug}`);
    revalidatePath(`/${slug}`);
    revalidatePath('/admin/blogs');
    updateTag('blogs');
    updateTag(`blog-${slug}`);
    return { success: true, blog: duplicate };
  } catch (err) {
    console.error('duplicateBlogAction error:', err);
    return { success: false, error: err instanceof Error ? err.message : 'Failed to duplicate blog post.' };
  }
}

// ─── BLOG SEO — SAVE ───────────────────────────────────────────────────────
export async function saveBlogSeoAction(blogId: number, seoData: any) {
  await requireAdmin(['admin', 'content_editor', 'seo_manager']);

  try {
    const currentBlog = (await db.select({ slug: blogPosts.slug }).from(blogPosts).where(eq(blogPosts.id, blogId)).limit(1))[0];
    if (!currentBlog) return { success: false, error: 'Blog not found.' };
    await db.update(blogPosts).set({
      seoSettings: seoData,
      updatedAt: new Date(),
    }).where(eq(blogPosts.id, blogId));

    await logAdminActivityAction({ type: 'blogs', action: 'Updated Blog SEO', details: `Updated SEO metadata for blog #${blogId}`, newEntry: { id: blogId } });
    if (currentBlog.slug) revalidatePath(`/${currentBlog.slug}`);
    revalidatePath('/admin/blogs');
    updateTag('blogs');
    updateTag(`blog-seo-${blogId}`);
    return { success: true };
  } catch (err: any) {
    console.error('saveBlogSeoAction error:', err);
    return { success: false, error: err.message || 'Failed to save SEO settings' };
  }
}

// ─── BLOG SEO — GET ────────────────────────────────────────────────────────
export async function getBlogSeoAction(blogId: number) {
  await requireAdmin(['admin', 'content_editor', 'seo_manager']);

  try {
    const getCachedBlogSeo = unstable_cache(
      async () => {
        const rows = await db.select({ seoSettings: blogPosts.seoSettings }).from(blogPosts).where(eq(blogPosts.id, blogId)).limit(1);
        if (rows && rows.length > 0) {
          return rows[0].seoSettings || null;
        }
        return null;
      },
      ['blog-seo', String(blogId)],
      { tags: ['blogs', `blog-seo-${blogId}`], revalidate: 300 }
    );
    return await getCachedBlogSeo();
  } catch (err) {
    console.error('getBlogSeoAction error:', err);
    return null;
  }
}

// ─── GET RELATED BLOGS (exclude current) ──────────────────────────────────
export async function getRelatedBlogs(excludeSlug: string, limit = 6) {
  try {
    const getCachedRelatedBlogs = unstable_cache(
      async () => {
        const rows = await db
          .select()
          .from(blogPosts)
          .where(eq(blogPosts.isPublished, true))
          .orderBy(desc(blogPosts.createdAt))
          .limit(limit + 1);
        return rows
          .filter((b) => typeof b.slug === 'string' && b.slug.trim() !== '' && b.slug !== excludeSlug)
          .slice(0, limit);
      },
      ['related-blogs', excludeSlug, String(limit)],
      { tags: ['blogs'], revalidate: 300 }
    );
    return await getCachedRelatedBlogs();
  } catch (err) {
    console.error('getRelatedBlogs DB error:', err);
    return [];
  }
}

// ─── GET BLOG CATEGORIES ───────────────────────────────────────────────────
export async function getBlogCategories() {
  try {
    const rows = await db
      .select({ value: siteSettings.value })
      .from(siteSettings)
      .where(eq(siteSettings.key, 'blog_categories'))
      .limit(1);

    if (rows && rows.length > 0) {
      return JSON.parse(rows[0].value) as string[];
    }
    // Default categories if none exist in db
    return [
      'Pilgrimage Guide',
      'Hajj Tips',
      'Umrah Guide',
      'Saudi Visa',
      'Travel Tips',
      'News & Updates',
      'Spiritual Journey',
    ];
  } catch (err) {
    console.error('getBlogCategories DB error:', err);
    return [
      'Pilgrimage Guide',
      'Hajj Tips',
      'Umrah Guide',
      'Saudi Visa',
      'Travel Tips',
      'News & Updates',
      'Spiritual Journey',
    ];
  }
}

// ─── SAVE BLOG CATEGORIES ──────────────────────────────────────────────────
export async function saveBlogCategories(categories: string[]) {
  await requireAdmin(['admin', 'content_editor', 'seo_manager']);

  try {
    const jsonStr = JSON.stringify(categories);
    const existing = await db
      .select()
      .from(siteSettings)
      .where(eq(siteSettings.key, 'blog_categories'))
      .limit(1);

    if (existing.length > 0) {
      await db.update(siteSettings)
        .set({ value: jsonStr, updatedAt: new Date() })
        .where(eq(siteSettings.key, 'blog_categories'));
    } else {
      await db.insert(siteSettings).values({
        key: 'blog_categories',
        value: jsonStr,
      });
    }

    // Log Activity
    await logAdminActivityAction({
      type: 'settings',
      action: 'Updated Blog Categories',
      details: `Saved ${categories.length} blog categories`,
    });

    revalidatePath('/admin/blogs');
    revalidatePath('/admin/blogs/edit');
    return { success: true };
  } catch (err: any) {
    console.error('saveBlogCategories DB error:', err);
    return { success: false, error: err.message || 'Failed to save categories' };
  }
}
