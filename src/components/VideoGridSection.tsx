"use client";

import { Play } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { getPublicVideoLibrary } from '@/actions/videoLibraryActions';
import type { VideoGridReference, VideoLibraryItem } from '@/lib/videoLibrary';
import { videoReferenceKey, videoReferenceUrl } from '@/lib/videoLibrary';

type VideoGridData = {
  title?: string;
  subheading?: string;
  videos?: VideoGridReference[];
};

function getYouTubeVideoId(value: string) {
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:') return null;

    const hostname = url.hostname.toLowerCase();
    let videoId: string | null = null;

    if (hostname === 'youtu.be') {
      videoId = url.pathname.split('/').filter(Boolean)[0] || null;
    } else if (hostname === 'youtube.com' || hostname.endsWith('.youtube.com')) {
      videoId = url.searchParams.get('v')
        || url.pathname.match(/^\/(?:embed|shorts|live)\/([^/]+)/)?.[1]
        || null;
    }

    if (!videoId || !/^[\w-]{11}$/.test(videoId)) return null;
    return videoId;
  } catch {
    return null;
  }
}

export default function VideoGridSection({ data, initialVideoLibrary }: { data?: VideoGridData; initialVideoLibrary?: VideoLibraryItem[] }) {
  const [activeIndex, setActiveIndex] = useState<number | null>(null);
  const [library, setLibrary] = useState<VideoLibraryItem[]>(initialVideoLibrary || []);

  useEffect(() => {
    if (initialVideoLibrary) return;
    let mounted = true;
    getPublicVideoLibrary().then(items => {
      if (mounted) setLibrary(items);
    }).catch(error => console.error('Could not load the global video library:', error));
    return () => { mounted = false; };
  }, [initialVideoLibrary]);

  const videos = useMemo(() => {
    const byKey = new Map(library.map(item => [item.libraryKey, item]));
    const byLegacyUrl = new Map(library.filter(item => item.legacySourceUrl).map(item => [item.legacySourceUrl, item]));
    return (Array.isArray(data?.videos) ? data.videos : [])
      .map((reference) => {
        const rawUrl = videoReferenceUrl(reference);
        const managed = byKey.get(videoReferenceKey(reference)) || byLegacyUrl.get(rawUrl);
        const url = managed?.sourceUrl || rawUrl;
        const videoId = getYouTubeVideoId(url);
        return {
          key: managed?.libraryKey || videoReferenceKey(reference) || url,
          url,
          videoId,
          title: managed?.title || (typeof reference === 'object' ? reference.title : '') || '',
          posterUrl: managed?.posterUrl || (typeof reference === 'object' ? reference.posterUrl : '') || '',
        };
      })
      .filter((video): video is typeof video & { videoId: string } => Boolean(video.videoId));
  }, [data?.videos, library]);

  if (!videos.length) return null;

  return (
    <section className="bg-white py-8 md:py-12">
      <div className="mx-auto w-full max-w-[1400px] px-5">
        {(data?.subheading || data?.title) && (
          <div className="mb-7 md:mb-10">
            {data?.subheading && (
              <p className="eyebrow">{data.subheading}</p>
            )}
            {data?.title && (
              <h2 className="font-serif text-primary text-[clamp(1.75rem,3vw,2.75rem)] leading-tight">
                {data.title}
              </h2>
            )}
          </div>
        )}

        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 xl:grid-cols-5">
          {videos.map((video, index) => (
            <div
              key={`${video.key}-${index}`}
              className="overflow-hidden rounded-2xl border-t-4 border-red bg-white shadow-lg shadow-slate-900/10"
            >
              {activeIndex === index ? (
                <iframe
                  className="aspect-[4/5] w-full bg-slate-950"
                  src={`https://www.youtube-nocookie.com/embed/${video.videoId}?autoplay=1&rel=0`}
                  title={video.title || `YouTube video ${index + 1}`}
                  loading="lazy"
                  allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                  allowFullScreen
                />
              ) : (
                <button
                  type="button"
                  onClick={() => setActiveIndex(index)}
                  aria-label={`Play ${video.title || `video ${index + 1}`}`}
                  className="group relative block aspect-[4/5] w-full bg-slate-950 bg-cover bg-center"
                  style={{ backgroundImage: `url(${video.posterUrl || `https://i.ytimg.com/vi/${video.videoId}/hqdefault.jpg`})` }}
                >
                  <span className="absolute inset-0 bg-black/10 transition-colors group-hover:bg-black/25" />
                  <span className="absolute left-1/2 top-1/2 flex h-16 w-16 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border-2 border-white/90 bg-black/35 text-white shadow-lg transition-transform group-hover:scale-110">
                    <Play className="ml-1 h-8 w-8 fill-current" aria-hidden="true" />
                  </span>
                </button>
              )}
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
