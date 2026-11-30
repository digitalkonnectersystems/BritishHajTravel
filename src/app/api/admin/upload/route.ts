import { filenameAlt } from '@/lib/mediaAlt';
import { revalidateTag } from 'next/cache';
import { NextRequest, NextResponse } from 'next/server';
import fs from 'fs/promises';
import path from 'path';
import { put } from '@vercel/blob';
import { getCurrentSession } from '@/lib/auth';
import { logAdminActivityAction } from '@/actions/activityActions';
import { db } from '@/db';
import { mediaFiles } from '@/db/schema';
import { eq, and } from 'drizzle-orm';
import { getMediaRoot, hashBuffer, optimizeImage } from '@/lib/mediaStorage';
import { validateSafeSvg } from '@/lib/safeSvg';

// Strict allow-list of recognized media subfolders matching public/images_BHT
const ALLOWED_SUBFOLDERS = new Set([
  'badges',
  'banners',
  'blogs',
  'branding',
  'brochures',
  'destinations',
  'flights',
  'hotels',
  'logos',
  'packages',
  'sections',
  'social',
  'umrah',
  'uploads',
]);

const SUBFOLDER_ALIASES: Record<string, string> = {
  backgrounds: 'banners',
  disclaimer: 'banners',
  footer: 'logos',
  login: 'branding',
  logo: 'logos',
  'packages/gallery': 'packages',
  visas: 'umrah',
};

const MAX_FILE_SIZE_BYTES = 10 * 1024 * 1024; // 10MB image/document limit
const MAX_VIDEO_SIZE_BYTES = 100 * 1024 * 1024;

function isValidSubfolder(value: string) {
  return ALLOWED_SUBFOLDERS.has(value) || /^gallery\/[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value);
}

export async function POST(req: NextRequest) {
  try {
    // A server-side upload endpoint must never accept anonymous uploads.
    const session = await getCurrentSession();
    if (!session || !['super_admin', 'admin', 'content_editor', 'seo_manager'].includes(session.role)) {
      return NextResponse.json({ success: false, error: 'Administrator login required' }, { status: 401 });
    }

    const provider = (process.env.MEDIA_STORAGE_PROVIDER || 'local').toLowerCase();
    if (!['blob', 'remote', 'local'].includes(provider)) {
      return NextResponse.json({ success: false, error: 'Unknown MEDIA_STORAGE_PROVIDER' }, { status: 500 });
    }
    if (provider === 'local' && process.env.VERCEL) {
      return NextResponse.json({ success: false, error: 'Local media storage cannot be used on Vercel functions' }, { status: 503 });
    }

    const formData = await req.formData();
    const file = formData.get('file') as File | null;
    let subfolder = (formData.get('subfolder') as string) || 'uploads';

    if (!file) {
      return NextResponse.json(
        { success: false, error: 'No file uploaded' },
        { status: 400 }
      );
    }

    // Validate subfolder against allow-list
    subfolder = subfolder.toLowerCase().trim();
    subfolder = SUBFOLDER_ALIASES[subfolder] || subfolder;
    if (!isValidSubfolder(subfolder)) {
      return NextResponse.json(
        {
          success: false,
          error: `Invalid subfolder "${subfolder}". Allowed folders: ${Array.from(ALLOWED_SUBFOLDERS).join(', ')}`,
        },
        { status: 400 }
      );
    }

    // Sanitize extension and base filename
    const originalExt = path.extname(file.name) || '.png';
    const imageDocumentExtensions = ['.jpg', '.jpeg', '.png', '.webp', '.gif', '.svg', '.pdf', '.ico', '.avif'];
    const videoExtensions = ['.mp4', '.webm', '.mov'];
    const cleanExt = originalExt.toLowerCase();
    if (file.type === 'image/svg+xml' && cleanExt !== '.svg') {
      return NextResponse.json(
        { success: false, error: 'SVG files must use the .svg extension.' },
        { status: 400 }
      );
    }
    const isVideo = videoExtensions.includes(cleanExt);
    const allowedExtensions = [...imageDocumentExtensions, ...videoExtensions];

    if (!allowedExtensions.includes(cleanExt)) {
      return NextResponse.json(
        { success: false, error: `Unsupported file type: ${cleanExt}. Allowed: images, PDF, SVG, MP4, WebM, or MOV.` },
        { status: 400 }
      );
    }

    const maxFileSize = isVideo ? MAX_VIDEO_SIZE_BYTES : MAX_FILE_SIZE_BYTES;
    if (file.size === 0) {
      return NextResponse.json({ success: false, error: 'Empty file cannot be uploaded' }, { status: 400 });
    }
    if (file.size > maxFileSize) {
      return NextResponse.json(
        { success: false, error: `File size exceeds maximum allowed limit of ${isVideo ? '100MB' : '10MB'}.` },
        { status: 400 }
      );
    }

    // Validate SVG BEFORE sending bytes to any storage provider.
    // Use the checked file for remote/Blob uploads as well as local storage.
    let safeFile: File = file;
    let checkedSvgBuffer: Buffer | null = null;
    if (cleanExt === '.svg') {
      try {
        checkedSvgBuffer = validateSafeSvg(Buffer.from(await file.arrayBuffer()));
        safeFile = new File([new Uint8Array(checkedSvgBuffer)], file.name, { type: 'image/svg+xml' });
      } catch (error) {
        return NextResponse.json({ success: false, error: error instanceof Error ? error.message : 'Unsafe SVG file' }, { status: 400 });
      }
    }

    const cleanBaseName = path
      .basename(file.name, originalExt)
      .trim()
      .replace(/\s+/g, '-')
      .replace(/[^a-zA-Z0-9_-]/g, '')
      .replace(/-+/g, '-')
      .replace(/^-|-$/g, '');
    const safeBaseName = (cleanBaseName || 'media').slice(0, 230);
    const preferredFilename = `${safeBaseName}${cleanExt}`;
    const altValue = formData.get('altText');
    const rawAltText = typeof altValue === 'string' ? altValue.trim().slice(0, 500) : '';
    const autoAltText = rawAltText || filenameAlt(preferredFilename);

    // Provider is explicit; no cross-provider fallback is permitted.
    // An optional remote media server stores media outside Vercel Blob. The remote
    // server requires a private bearer token and must return a public HTTPS URL.
    // Do NOT fall back to Blob when remote uploads fail: doing so would silently
    // increase Vercel Blob usage again.
    if (provider === 'remote') {
      const endpoint = process.env.MEDIA_UPLOAD_ENDPOINT;
      const token = process.env.MEDIA_UPLOAD_TOKEN;
      if (!endpoint?.startsWith('https://') || !token) {
        return NextResponse.json({ success: false, error: 'Set MEDIA_UPLOAD_ENDPOINT (HTTPS) and MEDIA_UPLOAD_TOKEN' }, { status: 503 });
      }
      try {
        const externalForm = new FormData();
        externalForm.append('file', safeFile, preferredFilename);
        externalForm.append('subfolder', subfolder);
        const result = await fetch(endpoint, {
          method: 'POST',
          headers: { Authorization: `Bearer ${token}` },
          body: externalForm,
          cache: 'no-store',
          signal: AbortSignal.timeout(45000),
        });
        const response = await result.json();
        if (!result.ok || !response?.success || typeof response.url !== 'string' || !response.url.startsWith('https://')) {
          throw new Error('The remote media server did not accept this file');
        }
        await db.insert(mediaFiles).values({name:preferredFilename,relativePath:response.url,altText:autoAltText,contentHash:hashBuffer(Buffer.from(await safeFile.arrayBuffer())),mimeType:cleanExt==='.svg'?'image/svg+xml':safeFile.type||'application/octet-stream',sizeBytes:safeFile.size,storage:'remote'}).onDuplicateKeyUpdate({set:{sizeBytes:safeFile.size,status:'active',updatedAt:new Date()}});
        revalidateTag('media-alt', 'max');
        await logAdminActivityAction({type:'media',action:'Uploaded Media File',details:`Uploaded ${preferredFilename} to remote storage`});
        return NextResponse.json({ success: true, url: response.url, relativePath: response.relativePath || null, altText: autoAltText });
      } catch (error) {
        console.error('Remote media upload failed:', error);
        return NextResponse.json({ success: false, error: 'Remote media upload failed. Check server settings and availability.' }, { status: 502 });
      }
    }

    // Existing Blob provider remains available until the remote host is ready.
    if (provider === 'blob' && process.env.BLOB_READ_WRITE_TOKEN) {
      try {
        let blobPath = '';
        let blob: Awaited<ReturnType<typeof put>> | undefined;
        let finalFilename = preferredFilename;
        for (let suffix = 0; suffix <= 999; suffix++) {
          finalFilename = `${safeBaseName}${suffix ? `-${suffix}` : ''}${cleanExt}`;
          blobPath = `images_BHT/${subfolder}/${finalFilename}`;
          try {
            blob = await put(blobPath, safeFile, { access: 'public', addRandomSuffix: false, allowOverwrite: false });
            break;
          } catch (error) {
            if (!/already exists|already exist|pathname.*exists/i.test(String(error))) throw error;
          }
        }
        if (!blob) throw new Error('No available filename');

        await db.insert(mediaFiles).values({name:finalFilename,relativePath:blob.url,altText:autoAltText,contentHash:hashBuffer(Buffer.from(await safeFile.arrayBuffer())),mimeType:cleanExt==='.svg'?'image/svg+xml':safeFile.type||'application/octet-stream',sizeBytes:safeFile.size,storage:'blob'}).onDuplicateKeyUpdate({set:{sizeBytes:safeFile.size,status:'active',updatedAt:new Date()}});
        revalidateTag('media-alt', 'max');
        await logAdminActivityAction({type:'media',action:'Uploaded Media File',details:`Uploaded ${preferredFilename} to blob storage`});
        return NextResponse.json({
          success: true,
          url: blob.url,
          relativePath: blobPath, altText: autoAltText,
        });
      } catch (blobErr: any) {
        console.error('Vercel Blob upload failed:', blobErr);
        return NextResponse.json({ success: false, error: 'Vercel Blob upload failed. Check Blob storage and limits.' }, { status: 502 });
      }
    }
    if (provider === 'blob') {
      return NextResponse.json({ success: false, error: 'Blob provider selected but BLOB_READ_WRITE_TOKEN is missing. No automatic local fallback was attempted.' }, { status: 503 });
    }

    // Explicit local provider: writes never silently fall back from Blob or remote.
    try {
      const findReusableLocalMedia = async (contentSha: string) => {
        const candidates = await db
          .select()
          .from(mediaFiles)
          .where(and(eq(mediaFiles.contentHash, contentSha), eq(mediaFiles.status, 'active')))
          .limit(10);
        for (const match of candidates) {
          if (
            (match.storage === 'local' || match.storage === 'public') &&
            path.dirname(match.relativePath) === subfolder &&
            path.basename(match.relativePath, path.extname(match.relativePath)) === safeBaseName
          ) {
            const root = match.storage === 'local' ? getMediaRoot() : path.join(process.cwd(), 'public', 'images_BHT');
            const exists = await fs.stat(path.join(root, match.relativePath)).then(s => s.isFile()).catch(() => false);
            if (exists) {
              if (!match.altText?.trim()) {
                await db.update(mediaFiles).set({ altText: autoAltText }).where(eq(mediaFiles.id, match.id));
                revalidateTag('media-alt', 'max');
              }
              return NextResponse.json({
                success: true,
                url: cleanExt === '.svg' ? `/media/${match.relativePath}` : `/images_BHT/${match.relativePath}`,
                relativePath: `images_BHT/${match.relativePath}`,
                reused: true,
                sizeBytes: match.sizeBytes,
                altText: match.altText?.trim() || autoAltText,
              });
            }
          }
        }
        return null;
      };

      const sourceBuffer = checkedSvgBuffer ?? Buffer.from(await file.arrayBuffer());
      const rawReuse = await findReusableLocalMedia(hashBuffer(sourceBuffer));
      if (rawReuse) return rawReuse;

      const transformed = await optimizeImage(sourceBuffer, cleanExt);
      const buffer = transformed.buffer;
      const sha = hashBuffer(buffer);
      // Reuse only matching content with the requested name and folder.
      const optimizedReuse = await findReusableLocalMedia(sha);
      if (optimizedReuse) return optimizedReuse;
      const storageRoot = getMediaRoot();
      const targetDir = path.join(storageRoot, subfolder);
      await fs.mkdir(targetDir, { recursive: true });

      let finalFilename = '';
      let targetFilePath = '';
      let written = false;
      const publicDir = path.join(process.cwd(), 'public', 'images_BHT', subfolder);
      for (let suffix = 0; suffix <= 999; suffix++) {
        finalFilename = `${safeBaseName}${suffix ? `-${suffix}` : ''}${transformed.extension}`;
        targetFilePath = path.join(targetDir, finalFilename);
        if (publicDir !== targetDir && await fs.stat(path.join(publicDir, finalFilename)).then(() => true).catch(() => false)) continue;
        const [reserved] = await db.select({ id: mediaFiles.id }).from(mediaFiles).where(eq(mediaFiles.relativePath, `${subfolder}/${finalFilename}`)).limit(1);
        if (reserved) continue;
        try { await fs.writeFile(targetFilePath, buffer, { flag: 'wx' }); written = true; break; }
        catch (error) { if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error; }
      }
      if (!written) throw new Error('No available filename');
      const relative = `${subfolder}/${finalFilename}`;
      try {
        await db.insert(mediaFiles).values({name:finalFilename, relativePath:relative, altText:autoAltText, contentHash:sha,sizeBytes:buffer.length,mimeType:transformed.extension==='.webp'?'image/webp':cleanExt==='.svg'?'image/svg+xml':file.type||'application/octet-stream', storage:'local'});
      } catch (databaseError) {
        await fs.unlink(targetFilePath).catch(()=>{});
        throw databaseError;
      }

      // Media route supports a persistent shared storage root across deployments.
      const publicUrl = cleanExt === '.svg' ? `/media/${subfolder}/${finalFilename}` : `/images_BHT/${subfolder}/${finalFilename}`;
      const relativePath = `images_BHT/${subfolder}/${finalFilename}`;

      revalidateTag('media-alt', 'max');
        await logAdminActivityAction({type:'media',action:'Uploaded Media File',details:`Uploaded ${finalFilename} to persistent storage`});
      return NextResponse.json({
        success: true,
        url: publicUrl,
        relativePath,
        sizeBytes: buffer.length,
        optimized: transformed.optimized,
        altText: autoAltText,
      });
    } catch (fsErr: any) {
      // If local filesystem is read-only (EROFS) and Blob wasn't configured
      if (fsErr.code === 'EROFS') {
        return NextResponse.json(
          {
            success: false,
            error:
              'This deployment has read-only filesystem storage. Configure Blob or a remote media server.',
          },
          { status: 500 }
        );
      }
      throw fsErr;
    }
  } catch (error: any) {
    console.error('Error in /api/admin/upload POST handler:', error);
    return NextResponse.json(
      { success: false, error: error?.message || 'Server error uploading file' },
      { status: 500 }
    );
  }
}
