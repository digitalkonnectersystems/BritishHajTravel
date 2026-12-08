'use client';

import { useState } from 'react';
import type { ReactNode } from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';
import PageBuilderPage from '@/app/admin/pages/edit/page';
import { PageSectionBuilderContext, type SharedPageSectionItem } from '@/components/admin/pageSectionBuilderContext';
import { isBlogBuiltinSection, type BlogContentSection } from '@/lib/blogSections';

type Props = {
  sections: BlogContentSection[];
  onChange: (sections: BlogContentSection[]) => void;
  renderBuiltin: (section: BlogContentSection) => ReactNode;
};

export default function BlogSectionsEditor({ sections, onChange, renderBuiltin }: Props) {
  const [openId, setOpenId] = useState<string | null>(sections.find((section) => isBlogBuiltinSection(section.type))?.id || null);

  const commit = (next: BlogContentSection[]) => {
    onChange(next.map((section, index) => ({ ...section, position: index + 1 })));
  };

  const move = (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= sections.length) return;
    const next = [...sections];
    [next[index], next[target]] = [next[target], next[index]];
    commit(next);
  };

  const moveToPosition = (index: number, requested: number) => {
    const target = Math.min(sections.length - 1, Math.max(0, Math.floor(requested || 1) - 1));
    if (target === index) return;
    const next = [...sections];
    const [section] = next.splice(index, 1);
    next.splice(target, 0, section);
    commit(next);
  };

  const customSections: SharedPageSectionItem[] = sections
    .filter((section) => !isBlogBuiltinSection(section.type))
    .map((section) => ({ id: section.id, type: section.type, title: section.title, hidden: section.hidden, data: section.data }));

  const mergeCustomSections = (updatedCustomSections: SharedPageSectionItem[]) => {
    const merged: BlogContentSection[] = [];
    const previousCustomIds = new Set(customSections.map((section) => section.id));
    const updatedIds = new Set(updatedCustomSections.map((section) => section.id));
    const reorderedExisting = updatedCustomSections.filter((section) => previousCustomIds.has(section.id));
    let existingIndex = 0;

    for (const section of sections) {
      if (isBlogBuiltinSection(section.type)) {
        merged.push(section);
        continue;
      }
      if (!updatedIds.has(section.id)) continue;
      const replacement = reorderedExisting[existingIndex++];
      if (replacement) merged.push({ ...replacement, position: merged.length + 1 });
    }

    for (const addedSection of updatedCustomSections.filter((section) => !previousCustomIds.has(section.id))) {
      merged.push({ ...addedSection, position: merged.length + 1 });
    }
    commit(merged);
  };

  return (
      <div className="relative rounded-2xl border border-slate-100 bg-white p-6 shadow-xs">
        <div className="mb-5 pr-0 sm:pr-40">
          <h2 className="m-0 text-base font-extrabold text-slate-900">Blog detail section positions</h2>
          <p className="mb-0 mt-1 text-xs text-gray-500">Set the complete main-column sequence here. Sidebar widgets remain separate.</p>
        </div>

        <div className="flex flex-col gap-3">
          {sections.map((section, index) => {
            const builtin = isBlogBuiltinSection(section.type);
            const expanded = builtin && openId === section.id;
            return (
              <div key={section.id} className="overflow-hidden rounded-xl border border-slate-200 bg-white">
                <div className="flex flex-wrap items-center gap-2 bg-slate-50 px-3 py-2.5">
                  <div className="flex flex-col">
                    <button type="button" disabled={index === 0} onClick={() => move(index, -1)} aria-label={`Move ${section.title} up`} className="border-0 bg-transparent p-0 text-slate-500 disabled:opacity-20"><ChevronUp className="h-4 w-4" /></button>
                    <button type="button" disabled={index === sections.length - 1} onClick={() => move(index, 1)} aria-label={`Move ${section.title} down`} className="border-0 bg-transparent p-0 text-slate-500 disabled:opacity-20"><ChevronDown className="h-4 w-4" /></button>
                  </div>
                  <label className="flex items-center gap-1 text-[10px] font-extrabold uppercase text-slate-500">
                    Position
                    <input type="number" min={1} max={sections.length} value={index + 1} onChange={(event) => moveToPosition(index, Number(event.target.value))} className="w-14 rounded-lg border border-slate-300 bg-white px-2 py-1 text-center text-xs font-bold text-slate-800" />
                  </label>
                  <button type="button" onClick={() => builtin && setOpenId(expanded ? null : section.id)} className={`min-w-0 flex-1 border-0 bg-transparent text-left ${builtin ? 'cursor-pointer' : 'cursor-default'}`}>
                    <span className="block truncate text-xs font-extrabold text-slate-900">{section.title}</span>
                    <span className="block truncate text-[10px] text-slate-500">{builtin ? 'Blog section — click to configure' : `${section.type} — configure in the exact Pages editor below`}</span>
                  </button>
                </div>
                {expanded && <div className="border-t border-slate-200 p-4">{renderBuiltin(section)}</div>}
              </div>
            );
          })}
        </div>
        <div className="mt-1">
        <PageSectionBuilderContext.Provider value={{ sections: customSections, onChange: mergeCustomSections }}>
          <PageBuilderPage />
        </PageSectionBuilderContext.Provider>
        </div>
      </div>
  );
}
