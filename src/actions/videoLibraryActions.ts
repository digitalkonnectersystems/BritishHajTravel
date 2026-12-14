'use server';

import { createHash, randomUUID } from 'node:crypto';
import { db } from '@/db';
import { blogPosts, sitePages, videoLibrary, visaProcessing } from '@/db/schema';
import { logAdminActivityAction } from '@/actions/activityActions';
import { requireAdmin } from '@/lib/requireAdmin';
import type { VideoGridReference, VideoLibraryItem } from '@/lib/videoLibrary';
import { videoReferenceKey, videoReferenceUrl } from '@/lib/videoLibrary';
import { and, asc, eq, isNull } from 'drizzle-orm';
import { revalidatePath, updateTag } from 'next/cache';

type VideoLibraryInput = {
  id?: number | null;
  libraryKey?: string;
  title: string;
  sourceUrl: string;
  posterUrl?: string;
  legacySourceUrl?: string;
  status?: 'published' | 'draft';
};

type SectionOwner = { sections: string | null };

function parseSections(value: string | null): any[] {
  if (!value) return [];
  try {
    const parsed = typeof value === 'string' ? JSON.parse(value) : value;
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function findVideoReferences(rows: SectionOwner[]): VideoGridReference[] {
  const references: VideoGridReference[] = [];
  for (const row of rows) {
    for (const section of parseSections(row.sections)) {
      if (section?.type !== 'Video Grid' || !Array.isArray(section?.data?.videos)) continue;
      references.push(...section.data.videos);
    }
  }
  return references;
}

function legacyLibraryKey(url: string): string {
  return `legacy_${createHash('sha256').update(url).digest('hex').slice(0, 48)}`;
}

function isValidYouTubeUrl(value: string): boolean {
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:') return false;
    const host = url.hostname.toLowerCase();
    return host === 'youtu.be' || host === 'youtube.com' || host.endsWith('.youtube.com');
  } catch {
    return false;
  }
}

function rowToItem(row: typeof videoLibrary.$inferSelect): VideoLibraryItem {
  return {
    id: row.id,
    libraryKey: row.libraryKey,
    title: row.title,
    sourceUrl: row.sourceUrl,
    posterUrl: row.posterUrl || '',
    legacySourceUrl: row.legacySourceUrl || '',
    status: row.status,
  };
}

async function queryLibrary(includeDrafts: boolean): Promise<VideoLibraryItem[]> {
  const filters = [isNull(videoLibrary.deletedAt)];
  if (!includeDrafts) filters.push(eq(videoLibrary.status, 'published'));
  const rows = await db.select().from(videoLibrary)
    .where(and(...filters))
    .orderBy(asc(videoLibrary.title), asc(videoLibrary.id));
  return rows.map(rowToItem);
}

/** Public data used to resolve stable Video Grid references at render time. */
export async function getPublicVideoLibrary(): Promise<VideoLibraryItem[]> {
  try {
    return await queryLibrary(false);
  } catch (error) {
    console.error('[Video Library] Read failed; run migration 0008_global_video_library.', error);
    return [];
  }
}

/**
 * Includes legacy URLs discovered in page JSON. They appear in the Videos menu
 * immediately, before an administrator has saved them as managed records.
 */
export async function getVideoLibraryAdminItems(): Promise<VideoLibraryItem[]> {
  await requireAdmin(['admin', 'content_editor', 'seo_manager']);

  const [pageRows, visaRows, blogRows] = await Promise.all([
    db.select({ sections: sitePages.sections }).from(sitePages),
    db.select({ sections: visaProcessing.sections }).from(visaProcessing),
    db.select({ sections: blogPosts.sections }).from(blogPosts),
  ]);
  const references = findVideoReferences([...pageRows, ...visaRows, ...blogRows]);

  let stored: VideoLibraryItem[] = [];
  try {
    stored = await queryLibrary(true);
  } catch (error) {
    console.error('[Video Library] Admin read failed; run migration 0008_global_video_library.', error);
  }

  const storedByKey = new Map(stored.map(item => [item.libraryKey, item]));
  const storedByLegacyUrl = new Map(stored.filter(item => item.legacySourceUrl).map(item => [item.legacySourceUrl, item]));
  const usage = new Map<string, number>();
  const discovered = new Map<string, VideoLibraryItem>();

  for (const reference of references) {
    const referenceKey = videoReferenceKey(reference);
    const rawUrl = videoReferenceUrl(reference);
    const key = referenceKey || (rawUrl ? legacyLibraryKey(rawUrl) : '');
    if (!key) continue;
    usage.set(key, (usage.get(key) || 0) + 1);
    if (storedByKey.has(key) || (rawUrl && storedByLegacyUrl.has(rawUrl))) continue;
    if (!rawUrl || discovered.has(key)) continue;
    discovered.set(key, {
      id: null,
      libraryKey: key,
      title: typeof reference === 'object' && reference.title?.trim() ? reference.title.trim() : 'Untitled video',
      sourceUrl: rawUrl,
      posterUrl: typeof reference === 'object' ? String(reference.posterUrl || '') : '',
      legacySourceUrl: rawUrl,
      status: 'published',
      discovered: true,
    });
  }

  return [...stored, ...discovered.values()]
    .map(item => ({
      ...item,
      usageCount: usage.get(item.libraryKey)
        || (item.legacySourceUrl ? references.filter(ref => videoReferenceUrl(ref) === item.legacySourceUrl).length : 0),
    }))
    .sort((a, b) => a.title.localeCompare(b.title) || a.sourceUrl.localeCompare(b.sourceUrl));
}

function refreshVideoLibrary() {
  revalidatePath('/admin/videos');
  revalidatePath('/', 'layout');
  updateTag('pages');
}

export async function saveVideoLibraryItemAction(input: VideoLibraryInput) {
  await requireAdmin(['admin', 'content_editor', 'seo_manager']);
  const id = input.id ? Number(input.id) : null;
  const title = String(input.title || '').trim();
  const sourceUrl = String(input.sourceUrl || '').trim();
  const posterUrl = String(input.posterUrl || '').trim();
  const legacySourceUrl = String(input.legacySourceUrl || '').trim();
  const requestedKey = String(input.libraryKey || '').trim();

  if (!title || title.length > 255) return { success: false, error: 'Title is required (maximum 255 characters).' };
  if (!isValidYouTubeUrl(sourceUrl)) return { success: false, error: 'Enter a valid HTTPS YouTube URL.' };
  if (sourceUrl.length > 2000 || posterUrl.length > 2000 || legacySourceUrl.length > 700) return { success: false, error: 'A URL is too long.' };
  if (posterUrl && !/^https:\/\//i.test(posterUrl) && !posterUrl.startsWith('/')) return { success: false, error: 'Poster must be an HTTPS URL or an internal / path.' };
  if (id !== null && (!Number.isInteger(id) || id < 1)) return { success: false, error: 'Invalid video ID.' };

  const libraryKey = requestedKey || `video_${randomUUID().replaceAll('-', '')}`;
  if (!/^[a-zA-Z0-9_-]{8,64}$/.test(libraryKey)) return { success: false, error: 'Invalid video library key.' };

  try {
    const values = {
      libraryKey,
      title,
      sourceUrl,
      posterUrl: posterUrl || null,
      legacySourceUrl: legacySourceUrl || null,
      status: input.status === 'draft' ? 'draft' as const : 'published' as const,
      updatedAt: new Date(),
      deletedAt: null,
    };
    let savedId = id;
    if (id !== null) {
      const current = await db.select({ id: videoLibrary.id }).from(videoLibrary)
        .where(and(eq(videoLibrary.id, id), isNull(videoLibrary.deletedAt))).limit(1);
      if (!current.length) return { success: false, error: 'Video was not found.' };
      await db.update(videoLibrary).set(values).where(eq(videoLibrary.id, id));
    } else {
      const existing = await db.select({ id: videoLibrary.id }).from(videoLibrary)
        .where(eq(videoLibrary.libraryKey, libraryKey)).limit(1);
      if (existing.length) {
        savedId = existing[0].id;
        await db.update(videoLibrary).set(values).where(eq(videoLibrary.id, savedId));
      } else {
        const created = await db.insert(videoLibrary).values(values).$returningId();
        savedId = created[0]?.id || null;
      }
    }
    await logAdminActivityAction({ type: 'video_library', action: id ? 'Updated Global Video' : 'Saved Global Video', details: `Video ${savedId}: ${title}` });
    refreshVideoLibrary();
    return { success: true, id: savedId, libraryKey };
  } catch (error) {
    console.error('[Video Library] Save failed', error);
    return { success: false, error: 'Could not save the video. Confirm the database migration has been run.' };
  }
}

export async function archiveVideoLibraryItemAction(id: number) {
  await requireAdmin(['admin', 'content_editor', 'seo_manager']);
  if (!Number.isInteger(id) || id < 1) return { success: false, error: 'Invalid video.' };
  try {
    const items = await getVideoLibraryAdminItems();
    const current = items.find(item => item.id === id);
    if (!current) return { success: false, error: 'Video was not found.' };
    if ((current.usageCount || 0) > 0) return { success: false, error: `This video is used in ${current.usageCount} section(s). Remove it from those sections first.` };
    await db.update(videoLibrary).set({ deletedAt: new Date(), status: 'draft', updatedAt: new Date() }).where(eq(videoLibrary.id, id));
    await logAdminActivityAction({ type: 'video_library', action: 'Archived Global Video', details: `Video ${id}: ${current.title}` });
    refreshVideoLibrary();
    return { success: true };
  } catch (error) {
    console.error('[Video Library] Archive failed', error);
    return { success: false, error: 'Unable to archive this video.' };
  }
}
