'use client';

import { createContext } from 'react';

export type SharedPageSectionItem = {
  id: string;
  type: string;
  title: string;
  hidden?: boolean;
  data?: Record<string, unknown>;
};

export type EmbeddedPageSectionBuilder = {
  sections: SharedPageSectionItem[];
  onChange: (sections: SharedPageSectionItem[]) => void;
};

export const PageSectionBuilderContext = createContext<EmbeddedPageSectionBuilder | null>(null);

