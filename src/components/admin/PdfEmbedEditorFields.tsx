'use client';

import { FileText, FolderOpen, Link2, Trash2 } from 'lucide-react';
import { useMediaPicker } from '@/components/admin/MediaPickerProvider';
import type { PdfEmbedData } from '@/components/PdfEmbedSection';

interface PdfEmbedEditorFieldsProps {
  data: PdfEmbedData;
  onChange: (field: string, value: unknown) => void;
}

export default function PdfEmbedEditorFields({ data, onChange }: PdfEmbedEditorFieldsProps) {
  const openMediaPicker = useMediaPicker();
  const sourceType = data?.sourceType === 'url' ? 'url' : 'media';
  const activeUrl = sourceType === 'url' ? (data?.externalUrl || '') : (data?.mediaUrl || '');

  const handleChooseFromMedia = () => {
    openMediaPicker({
      accept: 'application/pdf,.pdf',
      multiple: false,
      onSelect: (items) => {
        const picked = items[0];
        if (picked?.url) {
          onChange('sourceType', 'media');
          onChange('mediaUrl', picked.url);
          onChange('mediaName', picked.name || '');
        }
      },
    });
  };

  return (
    <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col gap-4 mt-1">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-[11px] font-extrabold text-primary uppercase tracking-wider flex items-center gap-1.5">
          <FileText className="w-3.5 h-3.5 text-red" />
          PDF Embed Preview
        </span>
        <span className="text-[10px] font-semibold text-slate-500 bg-slate-100 border border-slate-200 px-2 py-0.5 rounded-full">
          Use Media Library or URL (one active at a time)
        </span>
      </div>

      {/* Heading, Sub-heading & Alignment */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div>
          <label className="block text-[10px] font-extrabold text-gray-500 uppercase tracking-wider mb-1">
            Sub-heading / Eyebrow (Optional)
          </label>
          <input
            type="text"
            value={data?.subheading || ''}
            onChange={(e) => onChange('subheading', e.target.value)}
            placeholder="e.g. HAJJ GUIDE"
            className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-slate-50 text-xs font-semibold text-slate-800 outline-none focus:border-primary"
          />
        </div>
        <div>
          <label className="block text-[10px] font-extrabold text-gray-500 uppercase tracking-wider mb-1">
            Header / Title (Optional)
          </label>
          <input
            type="text"
            value={data?.title || ''}
            onChange={(e) => onChange('title', e.target.value)}
            placeholder="e.g. Nusuk Hajj Guide 2027"
            className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-slate-50 text-xs font-semibold text-slate-800 outline-none focus:border-primary"
          />
        </div>
        <div>
          <label className="block text-[10px] font-extrabold text-gray-500 uppercase tracking-wider mb-1">
            Header Alignment
          </label>
          <select
            value={data?.alignment === 'center' ? 'center' : 'left'}
            onChange={(e) => onChange('alignment', e.target.value)}
            className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-slate-50 text-xs font-semibold text-slate-800 outline-none focus:border-primary"
          >
            <option value="left">Left (Default)</option>
            <option value="center">Center</option>
          </select>
        </div>
      </div>

      {/* Live Heading Preview */}
      {(data?.subheading || data?.title) && (
        <div className={`rounded-xl border border-slate-100 bg-slate-50/70 px-4 py-3 ${data?.alignment === 'center' ? 'text-center' : 'text-left'}`}>
          {data?.subheading && (
            <p className="m-0 text-[11px] font-extrabold uppercase tracking-[0.14em] text-red">
              {data.subheading}
            </p>
          )}
          {data?.title && (
            <h4 className="m-0 mt-1 font-serif text-xl font-normal text-primary leading-tight">
              {data.title}
            </h4>
          )}
        </div>
      )}

      {/* Mutually Exclusive Source Selector */}
      <div className="flex flex-col gap-2">
        <span className="text-[10px] font-extrabold text-gray-500 uppercase tracking-wider">
          PDF Source
        </span>
        <div className="inline-flex w-fit rounded-xl border border-slate-200 bg-slate-100 p-1 gap-1">
          <button
            type="button"
            onClick={() => onChange('sourceType', 'media')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold border-none cursor-pointer transition-all ${
              sourceType === 'media'
                ? 'bg-white text-primary shadow-xs'
                : 'bg-transparent text-slate-600 hover:text-slate-800'
            }`}
          >
            <FolderOpen className="w-3.5 h-3.5" />
            Media Library
          </button>
          <button
            type="button"
            onClick={() => onChange('sourceType', 'url')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold border-none cursor-pointer transition-all ${
              sourceType === 'url'
                ? 'bg-white text-primary shadow-xs'
                : 'bg-transparent text-slate-600 hover:text-slate-800'
            }`}
          >
            <Link2 className="w-3.5 h-3.5" />
            URL
          </button>
        </div>

        {sourceType === 'media' ? (
          <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50/70 p-3.5 flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0 flex-1">
              {data?.mediaUrl ? (
                <div className="flex flex-col gap-0.5">
                  <span className="text-xs font-bold text-slate-800 truncate">
                    {data?.mediaName || 'Selected PDF'}
                  </span>
                  <span className="text-[11px] font-mono text-slate-500 truncate">
                    {data.mediaUrl}
                  </span>
                </div>
              ) : (
                <span className="text-xs text-slate-500">
                  No PDF selected from Media Library yet.
                </span>
              )}
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handleChooseFromMedia}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-primary text-white text-xs font-bold border-none cursor-pointer hover:opacity-90"
              >
                <FolderOpen className="w-3.5 h-3.5" />
                {data?.mediaUrl ? 'Change PDF' : 'Choose PDF'}
              </button>
              {data?.mediaUrl && (
                <button
                  type="button"
                  onClick={() => {
                    onChange('mediaUrl', '');
                    onChange('mediaName', '');
                  }}
                  aria-label="Remove selected PDF"
                  className="p-2 rounded-lg bg-red-50 text-red-600 border border-red-200 cursor-pointer hover:bg-red-100"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>
        ) : (
          <div>
            <input
              type="url"
              value={data?.externalUrl || ''}
              onChange={(e) => onChange('externalUrl', e.target.value)}
              placeholder="https://example.com/document.pdf or /media/guide.pdf"
              className="w-full px-3 py-2.5 rounded-lg border border-slate-200 bg-slate-50 text-xs font-mono font-semibold text-slate-800 outline-none focus:border-primary"
            />
          </div>
        )}
      </div>

      {/* Display Options */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div>
          <label className="block text-[10px] font-extrabold text-gray-500 uppercase tracking-wider mb-1">
            Preview Height (px)
          </label>
          <input
            type="number"
            min={300}
            max={1600}
            value={data?.heightPx ?? 700}
            onChange={(e) => onChange('heightPx', Math.max(300, Math.round(Number(e.target.value) || 700)))}
            className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-slate-50 text-xs font-mono font-semibold text-slate-800 outline-none focus:border-primary"
          />
        </div>
        <div>
          <label className="block text-[10px] font-extrabold text-gray-500 uppercase tracking-wider mb-1">
            Container Width
          </label>
          <select
            value={data?.container === 'full' ? 'full' : 'contained'}
            onChange={(e) => onChange('container', e.target.value)}
            className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-slate-50 text-xs font-semibold text-slate-800 outline-none focus:border-primary"
          >
            <option value="contained">Contained (Max Width)</option>
            <option value="full">Full Width (100%)</option>
          </select>
        </div>
      </div>

      {activeUrl.trim() && (
        <p className="text-[10px] text-slate-500 m-0">
          Active source: <span className="font-semibold text-slate-700">{sourceType === 'url' ? 'URL' : 'Media Library'}</span> · Preview renders inline with Open PDF and Download buttons.
        </p>
      )}
    </div>
  );
}
