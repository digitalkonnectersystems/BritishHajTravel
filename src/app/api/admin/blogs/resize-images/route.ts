import { NextRequest, NextResponse } from 'next/server';
import { and, eq, isNotNull } from 'drizzle-orm';
import { revalidatePath, revalidateTag } from 'next/cache';
import fs from 'node:fs/promises';
import path from 'node:path';
import { db } from '@/db';
import { blogPosts, mediaFiles } from '@/db/schema';
import { logAdminActivityAction } from '@/actions/activityActions';
import { getCurrentSession } from '@/lib/auth';
import { getMediaDirectories, imageType, safeMediaPath, validMediaPath } from '@/lib/mediaStorage';
import { resizeMediaToBlogCardRatio, type LocalMediaRecord } from '@/lib/renderedMediaStorage';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const BATCH_SIZE = 8;
const CAN_MANAGE_BLOGS = ['super_admin', 'admin', 'content_editor', 'seo_manager'];
const SITE_HOSTS = new Set([
  'britishhajtravel.com',
  'www.britishhajtravel.com',
  'new.britishhajtravel.com',
]);

type BlogImageReference = { relativePath: string | null };

function getLocalRelativePath(value: string, requestHost: string): string | null {
  try {
    let pathname: string;
    if (/^https?:\/\//i.test(value)) {
      const url = new URL(value);
      if (!SITE_HOSTS.has(url.hostname.toLowerCase()) && url.hostname.toLowerCase() !== requestHost) return null;
      pathname = url.pathname;
    } else {
      pathname = new URL(value, 'https://local.invalid').pathname;
    }

    let relativePath = '';
    if (pathname.startsWith('/images_BHT/')) relativePath = pathname.slice('/images_BHT/'.length);
    else if (pathname.startsWith('/media/')) relativePath = pathname.slice('/media/'.length);
    else if (pathname.startsWith('/uploads/')) relativePath = pathname.slice('/uploads/'.length);
    else return null;

    relativePath = decodeURIComponent(relativePath);
    if (!validMediaPath(relativePath) || !imageType(path.extname(relativePath))) return null;
    return relativePath;
  } catch {
    return null;
  }
}

async function findStoredImage(relativePath: string): Promise<LocalMediaRecord | null> {
  for (const { root, storage } of getMediaDirectories()) {
    const target = safeMediaPath(root, relativePath);
    try {
      const stat = await fs.stat(target);
      if (stat.isFile()) return { id: 0, relativePath, storage };
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') continue;
      throw error;
    }
  }
  return null;
}

function jsonError(error: unknown, status = 500) {
  const message = error instanceof Error ? error.message : 'Blog image resize failed';
  console.error('Blog image resize:', error);
  return NextResponse.json({ success: false, error: message }, { status });
}

export async function POST(request: NextRequest) {
  const session = await getCurrentSession();
  if (!session || !CAN_MANAGE_BLOGS.includes(session.role)) {
    return NextResponse.json({ success: false, error: 'Forbidden' }, { status: 403 });
  }

  try {
    const body = await request.json();
    const cursor = Number(body.cursor ?? 0);
    if (!Number.isInteger(cursor) || cursor < 0) {
      return NextResponse.json({ success: false, error: 'Invalid resize batch cursor' }, { status: 400 });
    }

    const blogRows = await db.select({ featuredImage: blogPosts.featuredImage, slug: blogPosts.slug })
      .from(blogPosts)
      .where(isNotNull(blogPosts.featuredImage));
    const referenceMap = new Map<string, BlogImageReference>();
    for (const row of blogRows) {
      const value = row.featuredImage?.trim();
      if (!value) continue;
      const relativePath = getLocalRelativePath(value, request.nextUrl.hostname.toLowerCase());
      const key = relativePath ? `local:${relativePath}` : `external:${value}`;
      if (!referenceMap.has(key)) referenceMap.set(key, { relativePath });
    }

    const references = [...referenceMap.values()];
    if (cursor > references.length) {
      return NextResponse.json({ success: false, error: 'Resize batch cursor is out of range' }, { status: 400 });
    }

    const batch = references.slice(cursor, cursor + BATCH_SIZE);
    const stats = { resized: 0, skipped: 0, failed: 0, bytesChanged: 0, failedDetails: [] as string[] };
    for (const reference of batch) {
      const relativePath = reference.relativePath;
      if (!relativePath) {
        stats.skipped++;
        continue;
      }

      try {
        const storedImage = await findStoredImage(relativePath);
        if (!storedImage) {
          stats.skipped++;
          continue;
        }

        const [mediaRecord] = await db.select({ id: mediaFiles.id })
          .from(mediaFiles)
          .where(eq(mediaFiles.relativePath, relativePath))
          .limit(1);
        const row = { ...storedImage, id: mediaRecord?.id ?? 0 };
        const result = await resizeMediaToBlogCardRatio(row, async (sizeBytes, contentHash) => {
          if (mediaRecord) {
            await db.update(mediaFiles)
              .set({ sizeBytes, contentHash, updatedAt: new Date() })
              .where(and(eq(mediaFiles.id, mediaRecord.id), eq(mediaFiles.relativePath, relativePath)));
          }
        });
        if (result.status === 'resized') {
          stats.resized++;
          stats.bytesChanged += result.bytesChanged;
        } else {
          stats.skipped++;
        }
      } catch (error) {
        stats.failed++;
        if (stats.failedDetails.length < 5) {
          stats.failedDetails.push(`${relativePath}: ${error instanceof Error ? error.message : 'Resize failed'}`);
        }
      }
    }

    const nextCursor = cursor + batch.length;
    const hasMore = nextCursor < references.length;
    if (!hasMore) {
      revalidatePath('/');
      revalidatePath('/blogs');
      revalidateTag('blogs', 'max');
      for (const slug of new Set(blogRows.map((row) => row.slug).filter((slug): slug is string => !!slug))) {
        revalidatePath(`/${slug}`);
      }
    }

    if (stats.resized > 0) {
      await logAdminActivityAction({
        type: 'blogs',
        action: 'Resized Blog Images',
        details: `Resized ${stats.resized} blog featured images to the card aspect ratio`,
        newEntry: stats,
      });
    }

    return NextResponse.json({
      success: true,
      total: references.length,
      processed: nextCursor,
      nextCursor,
      hasMore,
      ...stats,
    });
  } catch (error) {
    return jsonError(error);
  }
}
