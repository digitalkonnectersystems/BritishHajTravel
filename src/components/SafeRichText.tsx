'use client';

import { useContext, useEffect, useState, type MouseEvent } from 'react';
import { MediaAltContext } from '@/components/MediaImage';
import { resolveMediaAlt } from '@/lib/mediaAlt';
import { RICH_TEXT_PROSE_CLASS } from '@/lib/richTextProseClass';

// Editor content is HTML. Treat tags as markup rather than printing them as
// text, but never insert untrusted attributes, scripts or arbitrary embeds.
const ALLOWED = new Set([
  'p', 'div', 'span', 'br', 'strong', 'b', 'em', 'i', 'u', 's', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6',
  'ul', 'ol', 'li', 'blockquote', 'a', 'img', 'hr', 'pre', 'code', 'mark', 'sub', 'sup', 'table',
  'thead', 'tbody', 'tr', 'th', 'td',
]);
const DROP = new Set(['script', 'style', 'iframe', 'object', 'embed', 'form', 'input', 'button', 'svg', 'math', 'template']);
const STYLES = new Set(['color', 'background-color', 'font-size', 'font-family', 'font-weight', 'text-align', 'text-decoration', 'width', 'display', 'vertical-align', 'margin-left', 'margin-right']);

function normalizeEditorHtml(raw: string): string {
  const value = (raw || '').trim();
  if (!value || !/&lt;\/?(?:p|h[1-6]|strong|div|ul|ol|blockquote|span|br|a)\b/i.test(value)) return value;
  // Fully entity-escaped fragments are common in old rich-text records.
  // Decode only when the entire value is recognisable HTML markup.
  if (/^&lt;(?:p|div|h[1-6]|ul|ol|blockquote|strong|span)\b/i.test(value) && /&lt;\/[a-z][\w-]*&gt;\s*$/i.test(value)) {
    const textarea = document.createElement('textarea');
    textarea.innerHTML = value;
    if (/^<(?:p|div|h[1-6]|ul|ol|blockquote|strong|span)\b/i.test(textarea.value)) return textarea.value;
  }
  // Early Tiptap versions saved some source-mode HTML as escaped text in
  // paragraphs. Only convert paragraphs wholly consisting of recognizable
  // HTML; leave ordinary encoded less-than signs and code blocks intact.
  const documentValue = new DOMParser().parseFromString(value, 'text/html');
  for (const paragraph of Array.from(documentValue.body.querySelectorAll('p'))) {
    if (paragraph.children.length || !paragraph.textContent) continue;
    const decoded = paragraph.textContent.trim();
    if (!/^<(?:p|div|h[1-6]|ul|ol|li|strong|em|blockquote|span|a)\b/i.test(decoded) || !/<\/[a-z][\w-]*>\s*$/i.test(decoded)) continue;
    const template = documentValue.createElement('template');
    template.innerHTML = decoded;
    paragraph.replaceWith(template.content);
  }
  if (documentValue.body.innerHTML !== value) return documentValue.body.innerHTML;
  return value;
}

function safeUrl(url: string, image: boolean): boolean {
  const clean = url.trim();
  if (!clean) return false;
  if (clean.startsWith('/') && !clean.startsWith('//')) return true;
  if (image) return /^https:\/\//i.test(clean);
  return /^(https?:\/\/|mailto:|tel:|#)/i.test(clean);
}

function normalizeRichTextUrl(url: string): string {
  const clean = url.trim();
  return clean.startsWith('/uploads/')
    ? clean.replace(/^\/uploads\//, '/images_BHT/uploads/')
    : clean;
}

function scrubHtml(html: string, stripInlineTypography = false, metadata: Record<string, string> = {}): string {
  const doc = new DOMParser().parseFromString(normalizeEditorHtml(html), 'text/html');
  const visit = (root: Element) => {
    for (const child of Array.from(root.children)) {
      const tag = child.tagName.toLowerCase();
      if (DROP.has(tag)) { child.remove(); continue; }
      visit(child);
      if (!ALLOWED.has(tag)) { child.replaceWith(...Array.from(child.childNodes)); continue; }
      for (const attr of Array.from(child.attributes)) {
        const key = attr.name.toLowerCase(), value = attr.value.trim();
        const allowed =
          (tag === 'a' && key === 'href' && safeUrl(value, false)) ||
          (tag === 'img' && key === 'src' && safeUrl(value, true)) ||
          ((tag === 'img' || tag === 'a') && (key === 'alt' || key === 'title')) ||
          (tag === 'img' && key === 'width' && /^\d{1,4}(px)?$/.test(value)) ||
          (tag === 'img' && key === 'data-align' && /^(left|center|right)$/.test(value)) ||
          (key === 'style');
        if (!allowed) { child.removeAttribute(attr.name); continue; }
        if (key === 'style') {
          const safeDeclarations = value.split(';').map(part => {
            const colon = part.indexOf(':');
            if (colon < 0) return '';
            const property = part.slice(0, colon).trim().toLowerCase();
            const setting = part.slice(colon + 1).trim();
            if (stripInlineTypography && (property === 'font-size' || property === 'font-family')) return '';
            if (!STYLES.has(property) || !setting || /[<>{};\\]|url\s*\(|expression\s*\(|@import/i.test(setting)) return '';
            if (!/^[-\w\s.,#()%\/+\"']{1,100}$/.test(setting)) return '';
            return `${property}: ${setting}`;
          }).filter(Boolean);
          if (safeDeclarations.length) child.setAttribute('style', safeDeclarations.join('; '));
          else child.removeAttribute('style');
        }
        if (tag === 'a' && key === 'href') child.setAttribute('href', normalizeRichTextUrl(value));
      }
      if (tag === 'a') { child.setAttribute('rel', 'noopener noreferrer'); }
      if (tag === 'img' && !child.hasAttribute('alt')) child.setAttribute('alt', resolveMediaAlt(child.getAttribute('src') || '', undefined, metadata));
    }
  };
  visit(doc.body);
  return doc.body.innerHTML;
}

function handleRichTextClick(event: MouseEvent<HTMLDivElement>) {
  const target = event.target;
  if (!(target instanceof Element)) return;
  const anchor = target.closest('a');
  if (!(anchor instanceof HTMLAnchorElement) || !event.currentTarget.contains(anchor)) return;
  if (!anchor.textContent?.toLowerCase().includes('download visa application form')) return;

  const url = new URL(anchor.href, window.location.href);
  if (!/^https?:$/.test(url.protocol) || !url.pathname.toLowerCase().endsWith('.pdf')) return;

  event.preventDefault();
  window.open(url.toString(), '_blank', 'noopener,noreferrer');
}

function decodeMinimalEntities(raw: string): string {
  const value = (raw || '').trim();
  if (!value) return '';
  if (/^&lt;(?:p|div|h[1-6]|ul|ol|blockquote|strong|span)\b/i.test(value) && /&lt;\/[a-z][\w-]*&gt;\s*$/i.test(value)) {
    return value
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .replace(/&#39;/g, "'")
      .replace(/&amp;/g, '&');
  }
  return value;
}

function ssrScrubHtml(raw: string, downgradeH1 = true, metadata: Record<string, string> = {}): string {
  let html = decodeMinimalEntities(raw);
  if (!html) return '';
  html = html
    .replace(/<\s*(script|style|iframe|object|embed|form|input|button|svg|math|template)\b[^>]*>[\s\S]*?<\/\s*\1\s*>/gi, '')
    .replace(/<\s*(script|style|iframe|object|embed|form|input|button|svg|math|template)\b[^>]*\/?>/gi, '')
    .replace(/\s+on[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/(href|src)\s*=\s*(['"])\s*(?:javascript|vbscript|data:text\/html)[^'"]*\2/gi, '$1=$2#$2')
    .replace(/(href|src)\s*=\s*(['"])\/uploads\//gi, '$1=$2/images_BHT/uploads/');
  if (downgradeH1) {
    html = html.replace(/<\s*h1(\b[^>]*)>/gi, '<h2$1>').replace(/<\/\s*h1\s*>/gi, '</h2>');
  }
  // Preserve explicit empty alt attributes in editorial HTML; fill only missing alt.
  html = html.replace(/<img\b(?:[^>"']|"[^"]*"|'[^']*')*>/gi, tag => {
    if (/\salt\s*=/i.test(tag)) return tag;
    const src = tag.match(/\ssrc\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i);
    const alt = resolveMediaAlt(src?.[1] || src?.[2] || src?.[3] || '', undefined, metadata)
      .replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    return tag.replace(/\s*\/?\s*>$/, ending => ` alt="${alt}"${ending}`);
  });
  return html;
}

export default function SafeRichText({ html, className = '', unstyled = false, stripInlineTypography = false, downgradeH1 = true }: { html: string; className?: string; unstyled?: boolean; stripInlineTypography?: boolean; downgradeH1?: boolean }) {
  const metadata = useContext(MediaAltContext);
  const [sanitized, setSanitized] = useState(() => ssrScrubHtml(html || '', downgradeH1, metadata));
  useEffect(() => {
    const scrubbed = scrubHtml(html || '', stripInlineTypography, metadata);
    setSanitized(downgradeH1 ? scrubbed.replace(/<\s*h1(\b[^>]*)>/gi, '<h2$1>').replace(/<\/\s*h1\s*>/gi, '</h2>') : scrubbed);
  }, [html, stripInlineTypography, downgradeH1, metadata]);
  // Components with a dedicated typographic system may opt out of the shared prose utility classes.
  const proseClass = unstyled ? className : `${RICH_TEXT_PROSE_CLASS} ${className}`;
  if (!sanitized) return <div className={proseClass} onClick={handleRichTextClick} />;
  return <div className={proseClass} onClick={handleRichTextClick} dangerouslySetInnerHTML={{ __html: sanitized }} />;
}
