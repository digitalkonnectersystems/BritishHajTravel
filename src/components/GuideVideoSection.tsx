export function getGuideVideoEmbedUrl(value: string) {
  const trimmed = value.trim();
  if (/^[a-zA-Z0-9_-]{11}$/.test(trimmed)) {
    return `https://www.youtube-nocookie.com/embed/${encodeURIComponent(trimmed)}`;
  }

  try {
    const url = new URL(trimmed);
    const hostname = url.hostname.toLowerCase().replace(/^www\./, '');
    if (
      hostname === 'youtu.be'
      || hostname === 'youtube.com'
      || hostname.endsWith('.youtube.com')
      || hostname === 'youtube-nocookie.com'
      || hostname.endsWith('.youtube-nocookie.com')
    ) {
      const pathParts = url.pathname.split('/').filter(Boolean);
      const videoId = hostname === 'youtu.be'
        ? pathParts[0]
        : url.searchParams.get('v')
          || (['embed', 'shorts', 'live'].includes(pathParts[0]) ? pathParts[1] : null);
      return videoId ? `https://www.youtube-nocookie.com/embed/${encodeURIComponent(videoId)}` : null;
    }
    if (url.hostname === 'vimeo.com' || url.hostname.endsWith('.vimeo.com')) {
      const videoId = url.pathname.match(/\/(\d+)(?:\/|$)/)?.[1];
      return videoId ? `https://player.vimeo.com/video/${videoId}` : null;
    }
  } catch {
    return null;
  }
  return null;
}

export default function GuideVideoSection({ data = {} }: { data?: { source?: string; url?: string; title?: string; caption?: string } }) {
  const url = typeof data.url === 'string' ? data.url.trim() : '';
  if (!url) return null;

  return (
    <section className="bg-white px-4 py-8 md:px-6 md:py-12">
      <div className="mx-auto max-w-5xl">
        {data.title && <h2 className="mb-5 text-center text-2xl font-extrabold text-slate-900 md:text-3xl">{data.title}</h2>}
        {data.source === 'upload' ? (
          <video className="aspect-video w-full rounded-2xl bg-slate-950 shadow-sm" controls preload="metadata">
            <source src={url} />
            Your browser does not support the video tag.
          </video>
        ) : (() => {
          const embedUrl = getGuideVideoEmbedUrl(url);
          return embedUrl ? (
            <div className="aspect-video overflow-hidden rounded-2xl bg-slate-950 shadow-sm">
              <iframe
                className="h-full w-full"
                src={embedUrl}
                title={data.title || data.caption || 'Guide video'}
                loading="lazy"
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                allowFullScreen
              />
            </div>
          ) : (
            <p className="rounded-xl bg-red-50 p-4 text-sm text-red-700">This video link is not a supported YouTube or Vimeo URL.</p>
          );
        })()}
        {data.caption && <p className="mt-3 text-center text-sm text-gray-500">{data.caption}</p>}
      </div>
    </section>
  );
}
