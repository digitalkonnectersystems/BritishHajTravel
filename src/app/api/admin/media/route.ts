import { filenameAlt, hasRawTimestampNoise } from '@/lib/mediaAlt';
import { revalidateTag } from 'next/cache';
import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/db';
import { mediaFiles } from '@/db/schema';
import { asc, count, desc, eq, like, or, and, gt, inArray } from 'drizzle-orm';
import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { getCurrentSession } from '@/lib/auth';
import { logAdminActivityAction } from '@/actions/activityActions';
import {
  getMediaDirectories,
  getMediaRoot,
  hashBuffer,
  imageType,
  MAX_OPTIMIZED_BYTES,
  safeMediaPath,
  validMediaPath,
  walkMediaFiles,
} from '@/lib/mediaStorage';
import sharp from 'sharp';
import {
  intrinsicMediaDimensions,
  resizeMediaToMeasuredBounds,
  type RenderedSizeRequest,
} from '@/lib/renderedMediaStorage';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
const CAN_MANAGE = ['super_admin', 'admin', 'content_editor'];

function mimeOf(relative: string) {
  const ext = path.extname(relative).toLowerCase();
  return (
    ({
      '.webp': 'image/webp',
      '.jpg': 'image/jpeg',
      '.jpeg': 'image/jpeg',
      '.png': 'image/png',
      '.gif': 'image/gif',
      '.svg': 'image/svg+xml',
      '.avif': 'image/avif',
      '.ico': 'image/x-icon',
      '.pdf': 'application/pdf',
      '.mp4': 'video/mp4',
      '.webm': 'video/webm',
      '.mov': 'video/quicktime',
    } as Record<string, string>)[ext] || 'application/octet-stream'
  );
}

function cleanTitleFromFilename(filename: string): string {
  return filenameAlt(filename);
}

function publicUrlOf(row: { storage: string; relativePath: string }) {
  if ((row.storage === 'remote' || row.storage === 'blob') && /^https:\/\//.test(row.relativePath)) {
    return row.relativePath;
  }
  return mimeOf(row.relativePath) === 'image/svg+xml'
    ? `/media/${row.relativePath}`
    : `/images_BHT/${row.relativePath}`;
}

function jsonError(error: unknown, status = 500) {
  const message = error instanceof Error ? error.message : 'Media operation failed';
  console.error('Media Library:', error);
  return NextResponse.json({ success: false, error: message }, { status });
}

async function resolveExistingLocalFile(row: { storage: string; relativePath: string }) {
  if (!['local', 'public'].includes(row.storage) || !validMediaPath(row.relativePath)) {
    return null;
  }
  const primaryRoot =
    row.storage === 'public' ? path.join(process.cwd(), 'public', 'images_BHT') : getMediaRoot();
  const fallbackRoot =
    row.storage === 'public' ? getMediaRoot() : path.join(process.cwd(), 'public', 'images_BHT');
  const candidates = primaryRoot === fallbackRoot ? [primaryRoot] : [primaryRoot, fallbackRoot];
  for (const root of candidates) {
    try {
      const target = safeMediaPath(root, row.relativePath);
      const stat = await fs.stat(target);
      if (stat.isFile()) return target;
    } catch {
      // Try next root
    }
  }
  return null;
}

export async function GET(req: NextRequest) {
  const session = await getCurrentSession();
  if (!session || !CAN_MANAGE.includes(session.role)) {
    return NextResponse.json({ success: false, error: 'Forbidden' }, { status: 403 });
  }
  try {
    const url = new URL(req.url);
    const page = Math.max(1, Math.floor(Number(url.searchParams.get('page')) || 1));
    const limit = Math.min(100, Math.max(1, Number(url.searchParams.get('limit')) || 40));
    const search = (url.searchParams.get('search') || '').slice(0, 120);
    const type = url.searchParams.get('type') || 'all';
    const status = url.searchParams.get('status') === 'trash' ? 'trash' : 'active';
    const sortParam = url.searchParams.get('sort') || 'newest';
    const sort =
      sortParam === 'oldest'
        ? asc(mediaFiles.id)
        : sortParam === 'largest'
          ? desc(mediaFiles.sizeBytes)
          : sortParam === 'smallest'
            ? asc(mediaFiles.sizeBytes)
            : desc(mediaFiles.id);

    const predicates = [eq(mediaFiles.status, status)];
    if (search) {
      const escaped = `%${search.replace(/[%_]/g, '\\$&')}%`;
      predicates.push(
        or(
          like(mediaFiles.name, escaped),
          like(mediaFiles.relativePath, escaped),
          like(mediaFiles.title, escaped),
          like(mediaFiles.altText, escaped)
        )!
      );
    }
    if (type === 'images') predicates.push(like(mediaFiles.mimeType, 'image/%'));
    if (type === 'documents') predicates.push(eq(mediaFiles.mimeType, 'application/pdf'));
    if (type === 'videos') predicates.push(like(mediaFiles.mimeType, 'video/%'));
    if (type === 'oversized') {
      predicates.push(like(mediaFiles.mimeType, 'image/%'));
      predicates.push(gt(mediaFiles.sizeBytes, 102400));
    }

    const where = and(...predicates);
    const [rows, totals, activeCounts, trashCounts] = await Promise.all([
      db
        .select()
        .from(mediaFiles)
        .where(where)
        .orderBy(sort)
        .limit(limit)
        .offset((page - 1) * limit),
      db.select({ value: count() }).from(mediaFiles).where(where),
      db.select({ value: count() }).from(mediaFiles).where(eq(mediaFiles.status, 'active')),
      db.select({ value: count() }).from(mediaFiles).where(eq(mediaFiles.status, 'trash')),
    ]);

    const items = await Promise.all(
      rows.map(async (row) => {
        const cleanTitle =
          row.title?.trim() && !hasRawTimestampNoise(row.title)
            ? row.title.trim()
            : cleanTitleFromFilename(row.name);
        const cleanAlt =
          row.altText?.trim() && !hasRawTimestampNoise(row.altText)
            ? row.altText.trim()
            : filenameAlt(row.name);
        return {
          id: row.id,
          name: row.name,
          relativePath: row.relativePath,
          mimeType: row.mimeType,
          sizeBytes: row.sizeBytes,
          storage: row.storage,
          status: row.status,
          createdAt: row.createdAt,
          updatedAt: row.updatedAt,
          title: cleanTitle,
          altText: cleanAlt,
          hasStoredAlt: Boolean(row.altText?.trim() && !hasRawTimestampNoise(row.altText)),
          description: row.description || '',
          url: publicUrlOf(row),
          dimensions: row.mimeType.startsWith('image/') ? await intrinsicMediaDimensions(row) : null,
        };
      })
    );

    return NextResponse.json({
      success: true,
      items,
      total: totals[0]?.value || 0,
      active: activeCounts[0]?.value || 0,
      trash: trashCounts[0]?.value || 0,
      page,
      limit,
    });
  } catch (error) {
    return jsonError(error);
  }
}

async function optimizeOriginal(
  buffer: Buffer,
  extension: string
): Promise<{ buffer: Buffer; reachedTarget: boolean }> {
  // The filename and extension MUST stay unchanged for existing references.
  const source = sharp(buffer, { failOn: 'error', limitInputPixels: 100_000_000 });
  const meta = await source.metadata();
  if (!meta.width || !meta.height) throw new Error('Invalid image');

  let width = Math.min(meta.width, 1920);
  let height = Math.min(meta.height, 1920);
  let best = buffer;

  for (let attempt = 0; attempt < 30; attempt++) {
    const quality = [80, 65, 50, 38, 28, 18][attempt % 6];
    const resized = sharp(buffer, { limitInputPixels: 100_000_000 })
      .rotate()
      .resize({ width, height, fit: 'inside', withoutEnlargement: true });

    let candidate: Buffer;
    if (extension === '.webp') {
      candidate = await resized.webp({ quality, effort: 5 }).toBuffer();
    } else if (extension === '.jpg' || extension === '.jpeg') {
      candidate = await resized.jpeg({ quality, mozjpeg: true, progressive: true }).toBuffer();
    } else if (extension === '.png') {
      const colours = attempt >= 18 ? 64 : attempt >= 12 ? 128 : 256;
      candidate = await resized
        .png({ palette: true, quality, compressionLevel: 9, effort: 9, colours })
        .toBuffer();
    } else {
      candidate = await resized.avif({ quality, effort: 4 }).toBuffer();
    }

    if (candidate.length < best.length) best = candidate;
    if (candidate.length <= MAX_OPTIMIZED_BYTES) {
      return { buffer: candidate, reachedTarget: true };
    }
    if (attempt % 6 === 5) {
      width = Math.max(320, Math.floor(width * 0.75));
      height = Math.max(320, Math.floor(height * 0.75));
    }
  }

  if (best.length < buffer.length) {
    return { buffer: best, reachedTarget: best.length <= MAX_OPTIMIZED_BYTES };
  }
  throw new Error('Could not reduce this image further while preserving its format');
}

async function analyzeMediaForAltAndDescription(params: {
  title: string;
  mimeType: string;
  relativePath: string;
  name: string;
  dimensions?: { width: number; height: number } | null;
  fileTarget?: string | null;
  allowAi?: boolean;
}) {
  const cleanFromFile = cleanTitleFromFilename(params.name);
  const cleanTitle =
    params.title.trim() && !hasRawTimestampNoise(params.title)
      ? params.title.trim()
      : cleanFromFile || 'British Haj Travel media';
  const folder = params.relativePath.split('/')[0] || 'uploads';
  const isVideo = params.mimeType.startsWith('video/');
  const extLabel = isVideo
    ? params.mimeType.replace('video/', '').toUpperCase() || 'VIDEO'
    : params.mimeType.replace('image/', '').toUpperCase() || 'IMAGE';
  const dimText = params.dimensions ? `${params.dimensions.width}x${params.dimensions.height}px` : '';
  const aspectContext = isVideo
    ? 'video clip'
    : params.dimensions
      ? params.dimensions.width > params.dimensions.height * 1.25
        ? 'landscape banner'
        : params.dimensions.height > params.dimensions.width * 1.2
          ? 'portrait card'
          : 'square/compact card'
      : 'web display';

  const folderContextMap: Record<string, string> = {
    blogs: 'pilgrimage guide article',
    packages: 'Hajj and Umrah travel package',
    hotels: 'Makkah and Madinah hotel accommodation',
    banners: 'featured hero banner',
    branding: 'official brand identity',
    destinations: 'pilgrimage destination showcase',
    flights: 'flight and airline travel',
    umrah: 'Umrah pilgrimage service',
    logos: 'partner and accreditation logo',
    badges: 'verified travel accreditation badge',
    brochures: 'travel brochure preview',
    sections: 'homepage section visual',
    social: 'social media icon',
    uploads: 'managed media asset',
  };
  const folderLabel = folderContextMap[folder] || `managed ${folder} asset`;

  if (isVideo) {
    const altText = cleanTitle.toLowerCase().includes('british haj')
      ? `${cleanTitle} (${extLabel} video)`
      : `${cleanTitle} — ${folderLabel} video | British Haj Travel UK`;
    const description = `${extLabel} video asset for "${cleanTitle}", stored in the managed ${folder} folder for ${folderLabel} display on British Haj Travel UK.`;
    return {
      title: cleanTitle,
      altText: altText.slice(0, 500),
      description: description.slice(0, 2000),
    };
  }

  const apiKey = params.allowAi !== false ? process.env.ANTHROPIC_API_KEY || process.env.CLAUDE_API_KEY : undefined;
  if (apiKey) {
    try {
      const supportedVision = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'].includes(
        params.mimeType.toLowerCase()
      );
      let imageBlock: Record<string, unknown> | null = null;
      if (supportedVision && params.fileTarget) {
        const bytes = await fs.readFile(params.fileTarget).catch(() => null);
        if (bytes && bytes.length > 0 && bytes.length <= 3_500_000) {
          imageBlock = {
            type: 'image',
            source: {
              type: 'base64',
              media_type: params.mimeType.toLowerCase(),
              data: bytes.toString('base64'),
            },
          };
        }
      }

      const promptText = `Analyze this image for British Haj Travel UK using BOTH its visual content (if attached) AND its texted title and image type:
- Texted Title: "${cleanTitle}"
- Image Type (MIME): ${params.mimeType} (${extLabel}${dimText ? `, ${dimText}` : ''})
- Managed Folder Context: ${folder} (${folderLabel})

Return ONLY valid JSON with two fields:
1. "altText": Concise, accessibility-first and SEO-friendly alt text (max 125 characters) combining the texted title/subject and context without "image of" fluff or any numeric timestamp IDs.
2. "description": Smart 1-2 sentence description/notes mentioning the subject, ${extLabel} image type${dimText ? ` (${dimText})` : ''}, and intended ${folderLabel} usage.`;

      const content = imageBlock ? [imageBlock, { type: 'text', text: promptText }] : promptText;
      const aiRes = await fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': apiKey,
          'anthropic-version': '2023-06-01',
        },
        body: JSON.stringify({
          model: 'claude-3-5-haiku-20241022',
          max_tokens: 240,
          temperature: 0.3,
          messages: [{ role: 'user', content }],
        }),
        signal: AbortSignal.timeout(12000),
      });

      if (aiRes.ok) {
        const payload = await aiRes.json();
        const rawText = String(payload?.content?.[0]?.text || '')
          .trim()
          .replace(/^```json\s*/i, '')
          .replace(/^```\s*/i, '')
          .replace(/```$/i, '')
          .trim();
        const parsed = JSON.parse(rawText);
        if (parsed?.altText && parsed?.description) {
          return {
            title: cleanTitle,
            altText: String(parsed.altText).trim().slice(0, 500),
            description: String(parsed.description).trim().slice(0, 2000),
          };
        }
      }
    } catch (aiErr) {
      console.warn('Media Alt Text AI fallback engaged:', aiErr);
    }
  }

  // Smart deterministic analyzer using Texted Title + Media Type + Folder + Dimensions
  const altText =
    cleanTitle.toLowerCase().includes('british haj')
      ? `${cleanTitle} (${extLabel} ${aspectContext})`
      : `${cleanTitle} — ${folderLabel} | British Haj Travel UK`;

  const description = `${extLabel} ${aspectContext} image${dimText ? ` (${dimText})` : ''} for "${cleanTitle}", stored in the managed ${folder} folder for ${folderLabel} display on British Haj Travel UK.`;

  return {
    title: cleanTitle,
    altText: altText.slice(0, 500),
    description: description.slice(0, 2000),
  };
}

export async function PATCH(req: NextRequest) {
  const session = await getCurrentSession();
  if (!session || !CAN_MANAGE.includes(session.role)) {
    return NextResponse.json({ success: false, error: 'Forbidden' }, { status: 403 });
  }
  try {
    const body = await req.json();
    const id = Number(body.id || 0);
    if (!Number.isInteger(id) || id <= 0) {
      return NextResponse.json({ success: false, error: 'Invalid media ID' }, { status: 400 });
    }
    const [existing] = await db.select().from(mediaFiles).where(eq(mediaFiles.id, id)).limit(1);
    if (!existing) {
      return NextResponse.json({ success: false, error: 'Media item not found' }, { status: 404 });
    }

    const title = typeof body.title === 'string' ? body.title.trim().slice(0, 255) : existing.title;
    const altText = typeof body.altText === 'string' ? body.altText.trim().slice(0, 500) : existing.altText;
    const description =
      typeof body.description === 'string' ? body.description.trim().slice(0, 2000) : existing.description;

    await db
      .update(mediaFiles)
      .set({
        title: title || null,
        altText: altText || filenameAlt(existing.name),
        description: description || null,
        updatedAt: new Date(),
      })
      .where(eq(mediaFiles.id, id));

    revalidateTag('media-alt', 'max');
    await logAdminActivityAction({
      type: 'media',
      action: 'Updated Media Metadata',
      details: `Updated title/alt/description for ${existing.name}`,
      previousEntry: { title: existing.title, altText: existing.altText, description: existing.description },
      newEntry: { title, altText, description },
    });

    return NextResponse.json({
      success: true,
      item: {
        ...existing,
        title: title || cleanTitleFromFilename(existing.name),
        altText: altText || filenameAlt(existing.name),
        description: description || '',
        url: publicUrlOf(existing),
      },
    });
  } catch (error) {
    return jsonError(error);
  }
}

async function permanentlyDeleteTrashedMedia(rawIds: unknown) {
  const ids: number[] = Array.isArray(rawIds)
    ? rawIds.filter((v: unknown): v is number => Number.isInteger(v) && Number(v) > 0).slice(0, 50)
    : [];
  if (!ids.length) {
    return NextResponse.json({ success: false, error: 'Choose media files to delete permanently' }, { status: 400 });
  }
  const rows = await db
    .select()
    .from(mediaFiles)
    .where(and(inArray(mediaFiles.id, ids), eq(mediaFiles.status, 'trash')));
  if (!rows.length) {
    return NextResponse.json(
      { success: false, error: 'Only items in the Trash folder can be permanently deleted' },
      { status: 400 }
    );
  }
  for (const row of rows) {
    if (row.storage === 'local' && validMediaPath(row.relativePath)) {
      try {
        const target = safeMediaPath(getMediaRoot(), row.relativePath);
        await fs.unlink(target).catch(() => {});
      } catch {
        // ignore missing or unsafe file path
      }
    }
  }
  await db.delete(mediaFiles).where(inArray(mediaFiles.id, rows.map((r) => r.id)));
  revalidateTag('media-alt', 'max');
  await logAdminActivityAction({
    type: 'media',
    action: 'Permanently Deleted Media',
    details: `Deleted ${rows.length} trashed media records`,
    newEntry: { ids: rows.map((r) => r.id) },
  });
  return NextResponse.json({ success: true, updated: rows.length });
}

export async function DELETE(req: NextRequest) {
  const session = await getCurrentSession();
  if (!session || !CAN_MANAGE.includes(session.role)) {
    return NextResponse.json({ success: false, error: 'Forbidden' }, { status: 403 });
  }
  try {
    const body = await req.json();
    return await permanentlyDeleteTrashedMedia(body?.ids);
  } catch (error) {
    return jsonError(error);
  }
}

export async function POST(req: NextRequest) {
  const session = await getCurrentSession();
  if (!session || !CAN_MANAGE.includes(session.role)) {
    return NextResponse.json({ success: false, error: 'Forbidden' }, { status: 403 });
  }
  try {
    const body = await req.json();
    const action = String(body.action || '');

    if (action === 'generate-alt') {
      const id = Number(body.id || 0);
      if (!Number.isInteger(id) || id <= 0) {
        return NextResponse.json({ success: false, error: 'Invalid media ID' }, { status: 400 });
      }
      const [row] = await db.select().from(mediaFiles).where(eq(mediaFiles.id, id)).limit(1);
      if (!row) {
        return NextResponse.json({ success: false, error: 'Media item not found' }, { status: 404 });
      }
      if (!row.mimeType.startsWith('image/') && !row.mimeType.startsWith('video/')) {
        return NextResponse.json(
          { success: false, error: 'Alt Text analysis is only supported for image and video files.' },
          { status: 400 }
        );
      }

      const fileTarget = row.mimeType.startsWith('image/') ? await resolveExistingLocalFile(row) : null;
      const dimensions = row.mimeType.startsWith('image/') ? await intrinsicMediaDimensions(row) : null;
      const textedTitle =
        typeof body.title === 'string' && body.title.trim() && !hasRawTimestampNoise(body.title)
          ? body.title.trim()
          : row.title && !hasRawTimestampNoise(row.title)
            ? row.title
            : cleanTitleFromFilename(row.name);

      const generated = await analyzeMediaForAltAndDescription({
        title: textedTitle,
        mimeType: row.mimeType,
        relativePath: row.relativePath,
        name: row.name,
        dimensions,
        fileTarget,
      });

      return NextResponse.json({
        success: true,
        title: generated.title,
        altText: generated.altText,
        description: generated.description,
      });
    }

    if (action === 'bulk-alt') {
      const selectedIds: number[] = Array.isArray(body.ids)
        ? body.ids.filter((v: unknown) => Number.isInteger(v) && Number(v) > 0).slice(0, 100)
        : [];
      const cursor = Math.max(0, Math.floor(Number(body.cursor) || 0));

      const allRows =
        selectedIds.length > 0
          ? await db
              .select()
              .from(mediaFiles)
              .where(
                and(
                  eq(mediaFiles.status, 'active'),
                  inArray(mediaFiles.id, selectedIds),
                  or(like(mediaFiles.mimeType, 'image/%'), like(mediaFiles.mimeType, 'video/%'))!
                )
              )
              .orderBy(asc(mediaFiles.id))
          : await db
              .select()
              .from(mediaFiles)
              .where(
                and(
                  eq(mediaFiles.status, 'active'),
                  or(like(mediaFiles.mimeType, 'image/%'), like(mediaFiles.mimeType, 'video/%'))!,
                  gt(mediaFiles.id, cursor)
                )
              )
              .orderBy(asc(mediaFiles.id))
              .limit(21);

      const batch = selectedIds.length > 0 ? allRows : allRows.slice(0, 20);
      let analyzed = 0;
      let updated = 0;
      let skipped = 0;
      let failed = 0;

      for (const row of batch) {
        analyzed++;
        try {
          const needsTitle = !row.title?.trim() || hasRawTimestampNoise(row.title);
          const needsAlt =
            selectedIds.length > 0 || !row.altText?.trim() || hasRawTimestampNoise(row.altText);

          if (!needsTitle && !needsAlt) {
            skipped++;
            continue;
          }

          const dimensions = row.mimeType.startsWith('image/') ? await intrinsicMediaDimensions(row) : null;
          const generated = await analyzeMediaForAltAndDescription({
            title: needsTitle ? cleanTitleFromFilename(row.name) : row.title || cleanTitleFromFilename(row.name),
            mimeType: row.mimeType,
            relativePath: row.relativePath,
            name: row.name,
            dimensions,
            allowAi: false,
          });

          await db
            .update(mediaFiles)
            .set({
              title: needsTitle ? generated.title : row.title,
              altText: needsAlt ? generated.altText : row.altText,
              description: row.description?.trim() ? row.description : generated.description,
              updatedAt: new Date(),
            })
            .where(eq(mediaFiles.id, row.id));
          updated++;
        } catch {
          failed++;
        }
      }

      if (updated > 0) {
        revalidateTag('media-alt', 'max');
        await logAdminActivityAction({
          type: 'media',
          action: 'Generated Media ALT Text',
          details: `Analyzed ${analyzed} images/videos and updated ${updated} clean ALT tags`,
          newEntry: { analyzed, updated, skipped, failed },
        });
      }

      return NextResponse.json({
        success: true,
        analyzed,
        updated,
        skipped,
        failed,
        hasMore: selectedIds.length === 0 && allRows.length > 20,
        nextCursor: batch.length ? batch[batch.length - 1].id : cursor,
      });
    }

    if (action === 'delete-permanent') {
      return await permanentlyDeleteTrashedMedia(body.ids);
    }

    if (action === 'rescan') {
      const cursor = Math.max(0, Math.floor(Number(body.cursor) || 0));
      const entries = [] as { root: string; storage: 'local' | 'public'; relative: string; size: number }[];
      for (const { root, storage } of [...getMediaDirectories()].reverse()) {
        for (const file of await walkMediaFiles(root)) entries.push({ ...file, root, storage });
      }
      const batch = entries.slice(cursor, cursor + 40);
      for (const file of batch) {
        const name = path.basename(file.relative);
        const defaultTitle = cleanTitleFromFilename(name);
        const hashed = hashBuffer(await fs.readFile(safeMediaPath(file.root, file.relative)));
        await db
          .insert(mediaFiles)
          .values({
            name,
            title: defaultTitle || null,
            relativePath: file.relative,
            contentHash: hashed,
            mimeType: mimeOf(file.relative),
            sizeBytes: file.size,
            storage: file.storage,
          })
          .onDuplicateKeyUpdate({
            set: { sizeBytes: file.size, contentHash: hashed, storage: file.storage, updatedAt: new Date() },
          });
      }
      return NextResponse.json({
        success: true,
        indexed: batch.length,
        hasMore: cursor + batch.length < entries.length,
        nextCursor: cursor + batch.length,
        total: entries.length,
      });
    }

    if (action === 'trash' || action === 'restore') {
      const ids: number[] = Array.isArray(body.ids)
        ? body.ids.filter((v: unknown) => Number.isInteger(v) && Number(v) > 0).slice(0, 100)
        : [];
      if (!ids.length) return NextResponse.json({ success: false, error: 'Choose media files' }, { status: 400 });

      await db
        .update(mediaFiles)
        .set({
          status: action === 'trash' ? 'trash' : 'active',
          deletedAt: action === 'trash' ? new Date() : null,
          updatedAt: new Date(),
        })
        .where(inArray(mediaFiles.id, ids));

      revalidateTag('media-alt', 'max');
    await logAdminActivityAction({
        type: 'media',
        action: action === 'trash' ? 'Moved Media to Trash' : 'Restored Media',
        details: `${ids.length} media records`,
        newEntry: { ids },
      });
      return NextResponse.json({ success: true, updated: ids.length });
    }

    if (action === 'rendered-sizing') {
      const raw = body.measurements;
      if (!Array.isArray(raw) || raw.length < 1 || raw.length > 8) {
        return NextResponse.json({ success: false, error: 'Provide 1 to 8 measured images per batch' }, { status: 400 });
      }
      const measurements = new Map<string, RenderedSizeRequest>();
      for (const item of raw) {
        const relativePath = String(item?.relativePath || '');
        const renderedWidth = Number(item?.renderedWidth);
        const renderedHeight = Number(item?.renderedHeight);
        if (
          !validMediaPath(relativePath) ||
          !imageType(path.extname(relativePath)) ||
          ![renderedWidth, renderedHeight].every((n) => Number.isFinite(n) && n >= 1 && n <= 8192)
        ) {
          return NextResponse.json({ success: false, error: 'Invalid frontend image dimensions or path' }, { status: 400 });
        }
        const previous = measurements.get(relativePath);
        measurements.set(relativePath, {
          relativePath,
          renderedWidth: Math.max(previous?.renderedWidth || 0, renderedWidth),
          renderedHeight: Math.max(previous?.renderedHeight || 0, renderedHeight),
        });
      }
      const paths = [...measurements.keys()];
      const rows = await db
        .select()
        .from(mediaFiles)
        .where(and(eq(mediaFiles.status, 'active'), inArray(mediaFiles.relativePath, paths)));
      const byPath = new Map(rows.map((row) => [row.relativePath, row]));

      for (const relativePath of paths) {
        if (byPath.has(relativePath)) continue;
        for (const { root, storage } of getMediaDirectories()) {
          try {
            const target = safeMediaPath(root, relativePath);
            const stat = await fs.stat(target);
            if (!stat.isFile()) continue;
            const original = await fs.readFile(target);
            await db
              .insert(mediaFiles)
              .values({
                name: path.basename(relativePath),
                title: cleanTitleFromFilename(path.basename(relativePath)) || null,
                relativePath,
                contentHash: hashBuffer(original),
                mimeType: mimeOf(relativePath),
                sizeBytes: stat.size,
                storage,
              })
              .onDuplicateKeyUpdate({ set: { sizeBytes: stat.size, storage, updatedAt: new Date() } });
            const [indexed] = await db
              .select()
              .from(mediaFiles)
              .where(and(eq(mediaFiles.relativePath, relativePath), eq(mediaFiles.status, 'active')))
              .limit(1);
            if (indexed) byPath.set(relativePath, indexed);
            break;
          } catch (error) {
            if ((error as NodeJS.ErrnoException).code === 'ENOENT') continue;
            throw error;
          }
        }
      }

      const stats = { checked: paths.length, resized: 0, skipped: 0, failed: 0, bytesSaved: 0, details: [] as string[] };
      for (const relativePath of paths) {
        const row = byPath.get(relativePath);
        if (!row || !['local', 'public'].includes(row.storage)) {
          stats.skipped++;
          continue;
        }
        try {
          const result = await resizeMediaToMeasuredBounds(row, measurements.get(relativePath)!, async (sizeBytes, contentHash) => {
            await db.update(mediaFiles).set({ sizeBytes, contentHash, updatedAt: new Date() }).where(eq(mediaFiles.id, row.id));
          });
          if (result.status === 'resized') {
            stats.resized++;
            stats.bytesSaved += result.bytesSaved;
            stats.details.push(`${relativePath}: ${result.before?.width}x${result.before?.height} to ${result.after?.width}x${result.after?.height}`);
          } else stats.skipped++;
        } catch (error) {
          stats.failed++;
          stats.details.push(`${relativePath}: ${error instanceof Error ? error.message : 'Resize failed'}`);
        }
      }
      if (stats.resized > 0) {
        revalidateTag('media-alt', 'max');
    await logAdminActivityAction({
          type: 'media',
          action: 'Rendered Sizing',
          details: `Resized ${stats.resized} frontend images; saved ${stats.bytesSaved} bytes`,
          newEntry: { resized: stats.resized, failed: stats.failed, bytesSaved: stats.bytesSaved },
        });
      }
      return NextResponse.json({ success: true, ...stats });
    }

    if (action === 'optimize') {
      const singleId = Number(body.id || 0);
      const selectedIds: number[] = Array.isArray(body.ids)
        ? body.ids.filter((v: unknown) => Number.isInteger(v) && Number(v) > 0).slice(0, 100)
        : [];
      const cursor = Math.max(0, Math.floor(Number(body.cursor) || 0));

      const allRows = singleId
        ? await db.select().from(mediaFiles).where(eq(mediaFiles.id, singleId))
        : selectedIds.length > 0
          ? await db
              .select()
              .from(mediaFiles)
              .where(and(eq(mediaFiles.status, 'active'), inArray(mediaFiles.id, selectedIds)))
              .orderBy(asc(mediaFiles.id))
          : await db
              .select()
              .from(mediaFiles)
              .where(
                and(
                  eq(mediaFiles.status, 'active'),
                  gt(mediaFiles.sizeBytes, 102400),
                  like(mediaFiles.mimeType, 'image/%'),
                  gt(mediaFiles.id, cursor)
                )
              )
              .orderBy(asc(mediaFiles.id))
              .limit(13);

      const rows = singleId || selectedIds.length > 0 ? allRows : allRows.slice(0, 12);
      const stats = {
        checked: 0,
        optimized: 0,
        skipped: 0,
        failed: 0,
        bytesSaved: 0,
        failures: [] as string[],
        updatedItem: null as null | { id: number; sizeBytes: number; dimensions: { width: number; height: number } | null },
      };

      for (const row of rows) {
        if (row.sizeBytes <= 102400 || !imageType(path.extname(row.relativePath))) {
          stats.skipped++;
          continue;
        }
        const target = await resolveExistingLocalFile(row);
        if (!target) {
          stats.skipped++;
          continue;
        }
        stats.checked++;
        let tempFile = '';
        try {
          const original = await fs.readFile(target);
          if (original.length <= 102400) {
            await db.update(mediaFiles).set({ sizeBytes: original.length, updatedAt: new Date() }).where(eq(mediaFiles.id, row.id));
            stats.skipped++;
            continue;
          }
          const result = await optimizeOriginal(original, path.extname(row.relativePath).toLowerCase());
          tempFile = `${target}.optimizing-${crypto.randomUUID()}`;
          await fs.writeFile(tempFile, result.buffer, { flag: 'wx' });
          await fs.rename(tempFile, target);
          tempFile = '';
          await db
            .update(mediaFiles)
            .set({ sizeBytes: result.buffer.length, contentHash: hashBuffer(result.buffer), updatedAt: new Date() })
            .where(eq(mediaFiles.id, row.id));
          stats.optimized++;
          stats.bytesSaved += original.length - result.buffer.length;
          if (!result.reachedTarget && stats.failures.length < 10) {
            stats.failures.push(`${row.name}: Reduced to ${(result.buffer.length / 1024).toFixed(1)} KB (PNG complexity limit)`);
          }
          if (singleId) {
            stats.updatedItem = {
              id: row.id,
              sizeBytes: result.buffer.length,
              dimensions: await intrinsicMediaDimensions(row),
            };
          }
        } catch (error) {
          stats.failed++;
          if (stats.failures.length < 10) {
            stats.failures.push(`${row.name}: ${error instanceof Error ? error.message : 'Failed'}`);
          }
        } finally {
          if (tempFile) await fs.unlink(tempFile).catch(() => {});
        }
      }

      if ((singleId || selectedIds.length > 0) && stats.optimized > 0) {
        revalidateTag('media-alt', 'max');
    await logAdminActivityAction({
          type: 'media',
          action: 'Optimized Media Asset',
          details: singleId ? `Optimized media #${singleId}` : `Optimized ${stats.optimized} selected media files`,
          newEntry: { id: singleId || selectedIds, bytesSaved: stats.bytesSaved },
        });
      }

      return NextResponse.json({
        success: true,
        ...stats,
        hasMore: !singleId && selectedIds.length === 0 && allRows.length > 12,
        nextCursor: rows.length ? rows[rows.length - 1].id : cursor,
      });
    }

    return NextResponse.json({ success: false, error: 'Unknown action' }, { status: 400 });
  } catch (error) {
    return jsonError(error);
  }
}
