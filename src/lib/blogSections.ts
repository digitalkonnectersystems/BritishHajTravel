export const BLOG_BUILTIN_SECTION_TYPES = {
  form: 'blog-form',
  packageCategories: 'blog-package-categories',
  content: 'blog-content',
  faqs: 'blog-faqs',
} as const;

export type BlogBuiltinSectionType = typeof BLOG_BUILTIN_SECTION_TYPES[keyof typeof BLOG_BUILTIN_SECTION_TYPES];

export type BlogContentSection = {
  id: string;
  type: string;
  title: string;
  position: number;
  data?: Record<string, unknown>;
  hidden?: boolean;
};

export const BLOG_BUILTIN_SECTION_LABELS: Record<BlogBuiltinSectionType, string> = {
  [BLOG_BUILTIN_SECTION_TYPES.form]: 'Form displayed before article content',
  [BLOG_BUILTIN_SECTION_TYPES.packageCategories]: 'Package categories',
  [BLOG_BUILTIN_SECTION_TYPES.content]: 'Full blog content',
  [BLOG_BUILTIN_SECTION_TYPES.faqs]: 'FAQs',
};

export const DEFAULT_BLOG_SECTIONS: BlogContentSection[] = [
  { id: 'blog-form', type: BLOG_BUILTIN_SECTION_TYPES.form, title: BLOG_BUILTIN_SECTION_LABELS[BLOG_BUILTIN_SECTION_TYPES.form], position: 1 },
  { id: 'blog-package-categories', type: BLOG_BUILTIN_SECTION_TYPES.packageCategories, title: BLOG_BUILTIN_SECTION_LABELS[BLOG_BUILTIN_SECTION_TYPES.packageCategories], position: 2 },
  { id: 'blog-content', type: BLOG_BUILTIN_SECTION_TYPES.content, title: BLOG_BUILTIN_SECTION_LABELS[BLOG_BUILTIN_SECTION_TYPES.content], position: 3 },
  { id: 'blog-faqs', type: BLOG_BUILTIN_SECTION_TYPES.faqs, title: BLOG_BUILTIN_SECTION_LABELS[BLOG_BUILTIN_SECTION_TYPES.faqs], position: 4 },
];

export function isBlogBuiltinSection(type: string): type is BlogBuiltinSectionType {
  return Object.values(BLOG_BUILTIN_SECTION_TYPES).includes(type as BlogBuiltinSectionType);
}

export function normalizeBlogSections(value: unknown): BlogContentSection[] {
  let input: unknown = value;
  if (typeof input === 'string') {
    try { input = JSON.parse(input); } catch { input = null; }
  }
  if (!Array.isArray(input) || input.length === 0) return DEFAULT_BLOG_SECTIONS.map((section) => ({ ...section }));

  const seenIds = new Set<string>();
  const result: BlogContentSection[] = input.slice(0, 100).flatMap((entry: unknown, index): BlogContentSection[] => {
    if (!entry || typeof entry !== 'object') return [];
    const raw = entry as Record<string, unknown>;
    if (typeof raw.type !== 'string' || !raw.type.trim()) return [];
    const type = raw.type.trim().slice(0, 120);
    let id = typeof raw.id === 'string' && raw.id.trim() ? raw.id.trim().slice(0, 160) : `blog-section-${index + 1}`;
    if (seenIds.has(id)) id = `${id}-${index + 1}`;
    seenIds.add(id);
    return [{
      id,
      type,
      title: typeof raw.title === 'string' && raw.title.trim() ? raw.title.trim().slice(0, 255) : (isBlogBuiltinSection(type) ? BLOG_BUILTIN_SECTION_LABELS[type] : type),
      position: Number.isFinite(Number(raw.position)) ? Math.max(1, Math.floor(Number(raw.position))) : index + 1,
      data: raw.data && typeof raw.data === 'object' && !Array.isArray(raw.data) ? raw.data as Record<string, unknown> : {},
      hidden: raw.hidden === true,
    }];
  });

  // Built-in blocks cannot be lost: old and partially saved blogs remain editable.
  for (const required of DEFAULT_BLOG_SECTIONS) {
    if (!result.some((section) => section.type === required.type)) {
      result.push({ ...required, position: result.length + 1 });
    }
  }

  return result
    .sort((a, b) => a.position - b.position)
    .map((section, index) => ({ ...section, position: index + 1 }));
}

