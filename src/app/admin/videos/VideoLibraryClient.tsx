'use client';

import { useMemo, useState, useTransition } from 'react';
import { Archive, ExternalLink, Pencil, Plus, RefreshCw, Save, Search, Video, X } from 'lucide-react';
import { archiveVideoLibraryItemAction, getVideoLibraryAdminItems, saveVideoLibraryItemAction } from '@/actions/videoLibraryActions';
import type { VideoLibraryItem } from '@/lib/videoLibrary';

const EMPTY_VIDEO: VideoLibraryItem = {
  id: null,
  libraryKey: '',
  title: '',
  sourceUrl: '',
  posterUrl: '',
  legacySourceUrl: '',
  status: 'published',
};

export default function VideoLibraryClient({ initialVideos }: { initialVideos: VideoLibraryItem[] }) {
  const [videos, setVideos] = useState(initialVideos);
  const [editing, setEditing] = useState<VideoLibraryItem | null>(null);
  const [query, setQuery] = useState('');
  const [message, setMessage] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);
  const [pending, startTransition] = useTransition();

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return videos;
    return videos.filter(item => `${item.title} ${item.sourceUrl}`.toLowerCase().includes(needle));
  }, [query, videos]);

  const reload = async () => setVideos(await getVideoLibraryAdminItems());

  const save = () => {
    if (!editing) return;
    setMessage(null);
    startTransition(async () => {
      const result = await saveVideoLibraryItemAction(editing);
      if (!result.success) {
        setMessage({ kind: 'error', text: result.error || 'Could not save the video.' });
        return;
      }
      await reload();
      setEditing(null);
      setMessage({ kind: 'success', text: 'Video saved. Every Video Grid using it will now use these details.' });
    });
  };

  const archive = (item: VideoLibraryItem) => {
    if (!item.id || !window.confirm(`Archive “${item.title}”?`)) return;
    setMessage(null);
    startTransition(async () => {
      const result = await archiveVideoLibraryItemAction(item.id!);
      if (!result.success) {
        setMessage({ kind: 'error', text: result.error || 'Could not archive the video.' });
        return;
      }
      await reload();
      setMessage({ kind: 'success', text: 'Video archived.' });
    });
  };

  return (
    <div className="mx-auto w-full max-w-[1500px] p-4 sm:p-7">
      <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="m-0 flex items-center gap-2 text-xl font-black text-slate-900"><Video className="h-5 w-5 text-primary" /> Global Videos</h2>
          <p className="mb-0 mt-1 max-w-2xl text-xs text-slate-500">Manage Video Grid sources once. A URL changed here is updated everywhere the same video is used.</p>
        </div>
        <button type="button" onClick={() => { setEditing({ ...EMPTY_VIDEO }); setMessage(null); }} className="inline-flex items-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-xs font-extrabold text-white shadow-sm">
          <Plus className="h-4 w-4" /> Add video
        </button>
      </div>

      {message && <div className={`mb-4 rounded-xl border px-4 py-3 text-xs font-semibold ${message.kind === 'success' ? 'border-emerald-200 bg-emerald-50 text-emerald-800' : 'border-red-200 bg-red-50 text-red-700'}`}>{message.text}</div>}

      <div className="mb-4 flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 shadow-sm">
        <Search className="h-4 w-4 text-slate-400" />
        <input value={query} onChange={event => setQuery(event.target.value)} placeholder="Search videos by title or URL" className="min-w-0 flex-1 border-0 bg-transparent text-sm outline-none" />
        <button type="button" onClick={() => startTransition(reload)} disabled={pending} title="Refresh videos" className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"><RefreshCw className={`h-4 w-4 ${pending ? 'animate-spin' : ''}`} /></button>
      </div>

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {filtered.map(item => (
          <article key={item.libraryKey} className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
            <div className="aspect-video bg-slate-950 bg-cover bg-center" style={item.posterUrl ? { backgroundImage: `url(${item.posterUrl})` } : undefined}>
              {!item.posterUrl && <div className="flex h-full items-center justify-center"><Video className="h-10 w-10 text-white/45" /></div>}
            </div>
            <div className="p-4">
              <div className="mb-2 flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <h3 className="m-0 truncate text-sm font-extrabold text-slate-900">{item.title}</h3>
                  <p className="mb-0 mt-1 truncate text-[11px] text-slate-500">{item.sourceUrl}</p>
                </div>
                <span className={`shrink-0 rounded-full px-2 py-1 text-[9px] font-extrabold uppercase ${item.status === 'published' ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-700'}`}>{item.discovered ? 'Discovered' : item.status}</span>
              </div>
              <div className="mb-3 text-[10px] font-semibold text-slate-500">Used in {item.usageCount || 0} Video Grid section{item.usageCount === 1 ? '' : 's'}</div>
              <div className="flex items-center gap-2">
                <button type="button" onClick={() => { setEditing({ ...item }); setMessage(null); }} className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-blue-50 px-3 py-2 text-[11px] font-bold text-primary"><Pencil className="h-3.5 w-3.5" /> Edit globally</button>
                <a href={item.sourceUrl} target="_blank" rel="noreferrer" title="Open video" className="rounded-lg border border-slate-200 p-2 text-slate-600"><ExternalLink className="h-3.5 w-3.5" /></a>
                {item.id && <button type="button" onClick={() => archive(item)} disabled={pending || (item.usageCount || 0) > 0} title={(item.usageCount || 0) > 0 ? 'Remove this video from all sections before archiving' : 'Archive video'} className="rounded-lg border border-slate-200 p-2 text-red-600 disabled:cursor-not-allowed disabled:opacity-30"><Archive className="h-3.5 w-3.5" /></button>}
              </div>
            </div>
          </article>
        ))}
      </div>
      {!filtered.length && <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center text-sm text-slate-500">No videos found.</div>}

      {editing && (
        <div role="dialog" aria-modal="true" className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/55 p-4">
          <div className="w-full max-w-xl rounded-2xl bg-white p-5 shadow-2xl">
            <div className="mb-4 flex items-center justify-between">
              <div><h3 className="m-0 text-base font-black text-slate-900">{editing.id || editing.discovered ? 'Edit global video' : 'Add global video'}</h3><p className="mb-0 mt-1 text-[11px] text-slate-500">Changes apply to every page that references this video.</p></div>
              <button type="button" onClick={() => setEditing(null)} className="rounded-lg p-2 text-slate-500 hover:bg-slate-100"><X className="h-4 w-4" /></button>
            </div>
            <div className="space-y-3">
              <label className="block text-xs font-bold text-slate-700">Title<input value={editing.title} onChange={event => setEditing({ ...editing, title: event.target.value })} className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm font-normal" /></label>
              <label className="block text-xs font-bold text-slate-700">YouTube URL<input type="url" value={editing.sourceUrl} onChange={event => setEditing({ ...editing, sourceUrl: event.target.value })} placeholder="https://www.youtube.com/watch?v=..." className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm font-normal" /></label>
              <label className="block text-xs font-bold text-slate-700">Poster URL (optional)<input value={editing.posterUrl} onChange={event => setEditing({ ...editing, posterUrl: event.target.value })} placeholder="/uploads/... or https://..." className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm font-normal" /></label>
              <label className="block text-xs font-bold text-slate-700">Status<select value={editing.status} onChange={event => setEditing({ ...editing, status: event.target.value as 'published' | 'draft' })} className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm font-normal"><option value="published">Published</option><option value="draft">Draft</option></select></label>
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <button type="button" onClick={() => setEditing(null)} className="rounded-xl border border-slate-300 px-4 py-2.5 text-xs font-bold text-slate-700">Cancel</button>
              <button type="button" onClick={save} disabled={pending} className="inline-flex items-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-xs font-extrabold text-white disabled:opacity-60"><Save className="h-4 w-4" /> {pending ? 'Saving…' : 'Save video'}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
