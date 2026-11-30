/** Strip trailing upload Unix timestamps / random hashes (e.g. -1788528819570, _1788..., -1788...-175877, -1788...-a1b2c3d4) while keeping real years like 2026/2027. */
export function stripMediaTimestampSuffix(stem: string): string {
  return String(stem || '')
    .replace(/\.[^.]+$/, '')
    .replace(/(?:[-_]+1[5-9]\d{8,12}(?:[-_]+[a-z0-9]{1,16})*)+$/i, '')
    .replace(/(?:[-_]+[a-f0-9]{6,16})?[-_]+1[5-9]\d{8,12}$/i, '')
    .replace(/1[5-9]\d{8,12}(?:[-_]*[a-z0-9]{1,12})*$/i, '')
    .replace(/(?<!\d)1[5-9]\d{8,12}(?!\d)/g, '')
    .replace(/[-_]+$/g, '')
    .trim();
}

export function hasRawTimestampNoise(text: string | null | undefined): boolean {
  return /(?<!\d)1[5-9]\d{8,12}(?!\d)/.test(String(text || ''));
}

/** Shared filename fallback for upload, media library and public images. */
export function filenameAlt(value: string): string {
  let name = String(value || '').split(/[?#]/)[0].split(/[\\/]/).pop() || '';
  try { name = decodeURIComponent(name); } catch { /* malformed URL */ }
  const stripped = stripMediaTimestampSuffix(name);
  const cleaned = stripped
    .replace(/[-_]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^\w/, c => c.toUpperCase())
    .slice(0, 255);
  return cleaned || 'British Haj Travel media';
}
export function mediaAltKey(src: string): string {
  const clean = src.split(/[?#]/)[0];
  if (/^https?:\/\/(?:www\.)?britishhaj{1,2}travel\.com\//i.test(clean)) return mediaAltKey(new URL(clean).pathname);
  return clean.replace(/^\/?(?:images_BHT|media)\//, '/images_BHT/');
}
export function resolveMediaAlt(src: string, alt?: string | null, metadata?: Record<string, string>, decorative = false): string {
  if (decorative) return '';
  const key = mediaAltKey(src);
  const storedAlt = metadata && Object.prototype.hasOwnProperty.call(metadata, key) ? metadata[key]?.trim() : '';
  return storedAlt || alt?.trim() || filenameAlt(src);
}
