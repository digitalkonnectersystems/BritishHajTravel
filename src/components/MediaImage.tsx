"use client";
import { createContext, useContext, type ReactNode, type ComponentProps } from 'react';
import NextImage, { type ImageProps } from 'next/image';
import { resolveMediaAlt } from '@/lib/mediaAlt';
export const MediaAltContext = createContext<Record<string, string>>({});
export function MediaAltProvider({ metadata, children }: { metadata: Record<string, string>; children: ReactNode }) {
  return <MediaAltContext.Provider value={metadata}>{children}</MediaAltContext.Provider>;
}
export function MediaImg({ alt, decorative, ...props }: ComponentProps<'img'> & { decorative?: boolean }) {
  const metadata = useContext(MediaAltContext);
  return <img {...props} alt={resolveMediaAlt(typeof props.src === 'string' ? props.src : '', alt, metadata, decorative || props['aria-hidden'] === true || props['aria-hidden'] === 'true' || props.role === 'presentation' || props.role === 'none')} />;
}
export default function MediaImage({ alt, decorative, ...props }: Omit<ImageProps, 'alt'> & { alt?: string | null; decorative?: boolean }) {
  const metadata = useContext(MediaAltContext);
  const src = typeof props.src === 'string' ? props.src : 'default' in props.src ? props.src.default.src : props.src.src;
  return <NextImage {...props} alt={resolveMediaAlt(src, alt, metadata, decorative || props['aria-hidden'] === true || props['aria-hidden'] === 'true' || props.role === 'presentation' || props.role === 'none')} />;
}
