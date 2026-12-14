export type VideoLibraryItem = {
  id: number | null;
  libraryKey: string;
  title: string;
  sourceUrl: string;
  posterUrl: string;
  legacySourceUrl: string;
  status: 'published' | 'draft';
  usageCount?: number;
  discovered?: boolean;
};

export type VideoGridReference = string | {
  videoKey?: string;
  url?: string;
  title?: string;
  posterUrl?: string;
};

export function videoReferenceUrl(reference: VideoGridReference): string {
  return (typeof reference === 'string' ? reference : reference?.url || '').trim();
}

export function videoReferenceKey(reference: VideoGridReference): string {
  return typeof reference === 'string' ? '' : String(reference?.videoKey || '').trim();
}
