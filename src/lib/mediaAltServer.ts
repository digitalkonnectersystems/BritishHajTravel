import 'server-only';
import { unstable_cache } from 'next/cache';
import { db } from '@/db';
import { mediaFiles } from '@/db/schema';
import { and, eq, isNull, like, isNotNull } from 'drizzle-orm';
import { filenameAlt, hasRawTimestampNoise, mediaAltKey } from './mediaAlt';

const cachedMetadata = unstable_cache(async () => {
  const rows = await db.select({ path: mediaFiles.relativePath, name: mediaFiles.name, alt: mediaFiles.altText, storage: mediaFiles.storage })
    .from(mediaFiles).where(and(eq(mediaFiles.status, 'active'), isNull(mediaFiles.deletedAt), like(mediaFiles.mimeType, 'image/%'), isNotNull(mediaFiles.altText)));
  const entries: [string, string][] = [];
  for (const row of rows) {
    const rawAlt = row.alt?.trim();
    if (!rawAlt) continue;
    const src = ['local', 'public'].includes(row.storage) ? `/images_BHT/${row.path}` : row.path;
    const cleanAlt = hasRawTimestampNoise(rawAlt) ? filenameAlt(src) : rawAlt;
    entries.push([mediaAltKey(src), cleanAlt]);
  }
  return Object.fromEntries(entries);
}, ['public-media-alt-v1'], { revalidate: 60, tags: ['media-alt'] });
export async function getPublicMediaAlt() {
  try {
    return await cachedMetadata();
  } catch (error: unknown) {
    const code = (error as { code?: string; cause?: { code?: string } })?.cause?.code
      || (error as { code?: string })?.code;
    if (code === 'ER_BAD_FIELD_ERROR') {
      console.warn('Media alt metadata skipped: run the media_files ALTER TABLE SQL migration to add alt_text.');
    } else {
      console.error('Media alt metadata lookup failed', error);
    }
    return {};
  }
}
