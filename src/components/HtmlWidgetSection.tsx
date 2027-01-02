"use client";

import { useEffect, useRef } from 'react';

interface HtmlWidgetData {
  html?: string;
  label?: string;
  container?: 'full' | 'contained';
  paddingY?: 'none' | 'sm' | 'md' | 'lg';
  bgMain?: string;
  bgInside?: string;
}

const PADDING_CLASS: Record<NonNullable<HtmlWidgetData['paddingY']>, string> = {
  none: 'py-0',
  sm: 'py-4',
  md: 'py-8',
  lg: 'py-12',
};

/**
 * WordPress-style Custom HTML Widget section.
 * Accepts raw HTML (including <style>, <iframe>, and <script> embeds) and renders
 * the parsed DOM on the frontend so raw HTML tags are never displayed as text.
 */
export default function HtmlWidgetSection({ data }: { data?: HtmlWidgetData }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const html = typeof data?.html === 'string' ? data.html : '';
  const container = data?.container === 'full' ? 'w-full' : 'mx-auto max-w-[1360px] px-4';
  const paddingClass = PADDING_CLASS[data?.paddingY || 'none'];
  const bgMain = typeof data?.bgMain === 'string' && data.bgMain.trim() ? data.bgMain.trim() : '#ffffff';
  const bgInside = typeof data?.bgInside === 'string' && data.bgInside.trim() ? data.bgInside.trim() : '#ffffff';

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    // Reset container content and execute any embedded <script> tags cleanly
    el.innerHTML = html;

    const scripts = Array.from(el.querySelectorAll('script'));
    const appended: HTMLScriptElement[] = [];

    for (const oldScript of scripts) {
      const newScript = document.createElement('script');
      for (const attr of Array.from(oldScript.attributes)) {
        newScript.setAttribute(attr.name, attr.value);
      }
      if (oldScript.textContent) {
        newScript.textContent = oldScript.textContent;
      }
      oldScript.parentNode?.replaceChild(newScript, oldScript);
      appended.push(newScript);
    }

    return () => {
      for (const s of appended) {
        s.remove();
      }
    };
  }, [html]);

  if (!html.trim()) return null;

  return (
    <section
      className="bht-html-widget w-full"
      style={{ backgroundColor: bgMain }}
    >
      <div
        ref={containerRef}
        className={`${container} ${paddingClass}`}
        style={{ backgroundColor: bgInside }}
        suppressHydrationWarning
        dangerouslySetInnerHTML={{ __html: html }}
      />
    </section>
  );
}
