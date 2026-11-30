import { filenameAlt } from './mediaAlt';
/**
 * Client function to upload a file to local storage via /api/admin/upload route.
 */
async function prepareImageForUpload(file: File): Promise<File> {
  if (!file.type.startsWith('image/') || file.type === 'image/gif' || file.type === 'image/svg+xml') return file;

  try {
    const bitmap = await createImageBitmap(file);
    const maxDimension = 1920;
    const scale = Math.min(1, maxDimension / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const context = canvas.getContext('2d');
    if (!context) return file;
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/webp', 0.78));
    if (!blob || blob.size >= file.size) return file;
    return new File([blob], `${file.name.replace(/\.[^/.]+$/, '')}.webp`, { type: 'image/webp', lastModified: file.lastModified });
  } catch {
    return file;
  }
}

export async function uploadFile(file: File, subfolder: string = 'uploads', altText?: string): Promise<string | null> {
  try {
    const preparedFile = await prepareImageForUpload(file);
    const formData = new FormData();
    formData.append('file', preparedFile);
    formData.append('subfolder', subfolder);
    if (altText?.trim()) formData.append('altText', altText.trim());

    const res = await fetch('/api/admin/upload', {
      method: 'POST',
      body: formData,
    });

    const text = await res.text();
    let data: any = {};
    try {
      data = JSON.parse(text);
    } catch {
      console.error('Upload response not valid JSON:', text);
      alert('Upload failed: Server returned an invalid response. Please refresh the browser page and try again.');
      return null;
    }

    if (data.success && data.url) {
      return sanitizeMediaUrl(data.url);
    } else {
      console.error('Upload error:', data.error);
      alert(`Upload failed: ${data.error || 'Unknown error'}`);
      return null;
    }
  } catch (err: any) {
    console.error('Upload exception:', err);
    alert(`Upload failed: ${err.message || 'Network error'}`);
    return null;
  }
}

// Backward compatibility alias
export const uploadFileToFtp = uploadFile;

/**
 * Ensures any uploaded media URL is clean, rewrites legacy /media or /uploads paths,
 * and standardizes everything to /images_BHT.
 */
export function sanitizeMediaUrl(url: string): string {
  if (!url) return '';
  const mediaBase = (process.env.NEXT_PUBLIC_MEDIA_URL || '/images_BHT').replace(/\/$/, '');

  // Remote media uploads must keep their absolute URL. Rewriting the host into
  // /images_BHT would break images unless the file also exists in the Vercel app.
  if (/^https:\/\/media\.britishhajjtravel\.com\//i.test(url)) return url;
  if (url.startsWith('https://britishhajjtravel.com/media/')) {
    return url;
  }
  if (url.startsWith('https://www.britishhajjtravel.com/media/')) {
    return url;
  }

  // Preserve local media-route URLs. They can resolve files from MEDIA_STORAGE_ROOT,
  // even when the upload is outside the immutable Next.js public/ directory.
  if (url.startsWith('/media/')) return url;
  if (url.startsWith('/uploads/')) {
    return url.replace(/^\/uploads\//, `${mediaBase}/uploads/`);
  }
  if (url.startsWith('uploads/')) {
    return `${mediaBase}/${url}`;
  }
  if (url.startsWith('images_BHT/')) {
    return `/${url}`;
  }

  return url;
}

/**
 * Auto-generates clean, SEO-optimized Alt Text for any uploaded image file or path across all CRUDs.
 */
export function generateAutoAltText(fileOrName: File | string, _contextTitle?: string): string {
  return filenameAlt(typeof fileOrName === 'string' ? fileOrName : fileOrName.name);
}
