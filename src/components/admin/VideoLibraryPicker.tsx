'use client';

import { useEffect, useMemo, useState } from 'react';
import { Check, LoaderCircle, Search, Video } from 'lucide-react';
import { getVideoLibraryAdminItems } from '@/actions/videoLibraryActions';
import type { VideoGridReference, VideoLibraryItem } from '@/lib/videoLibrary';
import { videoReferenceKey, videoReferenceUrl } from '@/lib/videoLibrary';

export default function VideoLibraryPicker({ value, onChange }: { value: VideoGridReference[]; onChange: (next: VideoGridReference[]) => void }) {
  const [items, setItems] = useState<VideoLibraryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState('');

  useEffect(() => {
    let mounted = true;
    getVideoLibraryAdminItems().then(result => {
      if (mounted) setItems(result.filter(item => item.status === 'published'));
    }).finally(() => { if (mounted) setLoading(false); });
    return () => { mounted = false; };
  }, []);

  const selectedKeys = useMemo(() => new Set(value.map(reference => {
    const key = videoReferenceKey(reference);
    if (key) return key;
    const rawUrl = videoReferenceUrl(reference);
    return items.find(item => item.legacySourceUrl === rawUrl || item.sourceUrl === rawUrl)?.libraryKey || rawUrl;
  }).filter(Boolean)), [items, value]);

  const filtered = items.filter(item => `${item.title} ${item.sourceUrl}`.toLowerCase().includes(query.trim().toLowerCase()));

  const toggle = (item: VideoLibraryItem) => {
    if (selectedKeys.has(item.libraryKey)) {
      onChange(value.filter(reference => {
        const key = videoReferenceKey(reference);
        const rawUrl = videoReferenceUrl(reference);
        return key !== item.libraryKey && rawUrl !== item.legacySourceUrl && rawUrl !== item.sourceUrl;
      }));
      return;
    }
    onChange([...value, { videoKey: item.libraryKey, url: item.sourceUrl, title: item.title, posterUrl: item.posterUrl }]);
  };

  if (loading) return <div className="flex items-center gap-2 rounded-lg bg-slate-50 p-3 text-xs text-slate-500"><LoaderCircle className="h-4 w-4 animate-spin" /> Loading global videos…</div>;

  return (
    <div className="space-y-2">
      <div className="flex items-center gap-2 rounded-lg border border-slate-300 px-3 py-2">
        <Search className="h-3.5 w-3.5 text-slate-400" />
        <input value={query} onChange={event => setQuery(event.target.value)} placeholder="Search the global video library" className="min-w-0 flex-1 border-0 bg-transparent text-xs outline-none" />
      </div>
      <div className="max-h-64 space-y-2 overflow-y-auto rounded-lg border border-slate-200 bg-slate-50 p-2">
        {filtered.map(item => {
          const selected = selectedKeys.has(item.libraryKey);
          return <button key={item.libraryKey} type="button" onClick={() => toggle(item)} className={`flex w-full items-center gap-3 rounded-lg border p-2.5 text-left transition ${selected ? 'border-primary bg-blue-50' : 'border-slate-200 bg-white hover:border-blue-300'}`}>
            <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${selected ? 'bg-primary text-white' : 'bg-slate-100 text-slate-500'}`}>{selected ? <Check className="h-4 w-4" /> : <Video className="h-4 w-4" />}</span>
            <span className="min-w-0 flex-1"><span className="block truncate text-xs font-bold text-slate-800">{item.title}</span><span className="block truncate text-[10px] text-slate-500">{item.sourceUrl}</span></span>
            <span className="text-[10px] font-bold text-slate-500">{selected ? 'Selected' : 'Add'}</span>
          </button>;
        })}
        {!filtered.length && <div className="p-4 text-center text-xs text-slate-500">No videos match. Add one from the Videos sidebar menu.</div>}
      </div>
      <p className="m-0 text-[10px] text-slate-500">{selectedKeys.size} video{selectedKeys.size === 1 ? '' : 's'} selected. Manage URLs and titles from the global Videos menu.</p>
    </div>
  );
}
