'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  FileCode2,
  Info,
  RefreshCw,
  RotateCcw,
  Save,
} from 'lucide-react';

interface HtaccessConfigCardProps {
  onNotify?: (title: string, message: string, type?: 'success' | 'error' | 'warning' | 'info') => void;
}

const MAX_BYTES = 64 * 1024;

const DEFAULT_HTACCESS = `# Default Apache / LiteSpeed .htaccess rules
# Note: Ignored by Next.js Node.js / Vercel SSR deployments.

Options -Indexes

<IfModule mod_rewrite.c>
  RewriteEngine On
  RewriteCond %{HTTPS} !=on
  RewriteRule ^ https://%{HTTP_HOST}%{REQUEST_URI} [L,R=301]
</IfModule>

<IfModule mod_headers.c>
  Header always set X-Content-Type-Options "nosniff"
  Header always set X-Frame-Options "SAMEORIGIN"
  Header always set Referrer-Policy "strict-origin-when-cross-origin"
</IfModule>
`;

const SNIPPETS: Array<{ label: string; code: string }> = [
  {
    label: '+ Force HTTPS',
    code: `# Force HTTPS
<IfModule mod_rewrite.c>
  RewriteEngine On
  RewriteCond %{HTTPS} !=on
  RewriteRule ^ https://%{HTTP_HOST}%{REQUEST_URI} [L,R=301]
</IfModule>`,
  },
  {
    label: '+ Force www',
    code: `# Force www
<IfModule mod_rewrite.c>
  RewriteEngine On
  RewriteCond %{HTTP_HOST} !^www\\. [NC]
  RewriteRule ^ https://www.%{HTTP_HOST}%{REQUEST_URI} [L,R=301]
</IfModule>`,
  },
  {
    label: '+ Remove www',
    code: `# Remove www
<IfModule mod_rewrite.c>
  RewriteEngine On
  RewriteCond %{HTTP_HOST} ^www\\.(.+)$ [NC]
  RewriteRule ^ https://%1%{REQUEST_URI} [L,R=301]
</IfModule>`,
  },
  {
    label: '+ Security Headers',
    code: `# Security Headers
<IfModule mod_headers.c>
  Header always set X-Content-Type-Options "nosniff"
  Header always set X-Frame-Options "SAMEORIGIN"
  Header always set Referrer-Policy "strict-origin-when-cross-origin"
  Header always set Permissions-Policy "geolocation=(), microphone=(), camera=()"
</IfModule>`,
  },
  {
    label: '+ Browser Caching',
    code: `# Browser Caching
<IfModule mod_expires.c>
  ExpiresActive On
  ExpiresByType image/webp "access plus 1 year"
  ExpiresByType image/jpeg "access plus 1 year"
  ExpiresByType image/png "access plus 1 year"
  ExpiresByType image/svg+xml "access plus 1 year"
  ExpiresByType text/css "access plus 1 month"
  ExpiresByType application/javascript "access plus 1 month"
</IfModule>`,
  },
  {
    label: '+ Block Directory Listing',
    code: `# Block Directory Listing
Options -Indexes`,
  },
];

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  return `${(bytes / 1024).toFixed(1)} KB`;
}

function formatDateTime(iso: string | null): string {
  if (!iso) return 'Never';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'Never';
  return d.toLocaleString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export default function HtaccessConfigCard({ onNotify }: HtaccessConfigCardProps) {
  const [content, setContent] = useState('');
  const [savedContent, setSavedContent] = useState('');
  const [updatedAt, setUpdatedAt] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadConfig = useCallback(async (signal?: AbortSignal) => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/admin/seo/htaccess', { cache: 'no-store', signal });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || 'Failed to load .htaccess configuration.');
      const next = typeof data.content === 'string' ? data.content : '';
      setContent(next);
      setSavedContent(next);
      setUpdatedAt(typeof data.updatedAt === 'string' ? data.updatedAt : null);
    } catch (err) {
      if ((err as Error)?.name === 'AbortError') return;
      setError((err as Error)?.message || 'Failed to load .htaccess configuration.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const ctrl = new AbortController();
    const timer = window.setTimeout(() => {
      void loadConfig(ctrl.signal);
    }, 0);
    return () => {
      window.clearTimeout(timer);
      ctrl.abort();
    };
  }, [loadConfig]);

  const byteSize = useMemo(() => new TextEncoder().encode(content).length, [content]);
  const lineCount = useMemo(() => (content ? content.split(/\r?\n/).length : 0), [content]);
  const isDirty = content !== savedContent;
  const isConfigured = content.trim().length > 0;
  const overLimit = byteSize > MAX_BYTES;

  const handleAppendSnippet = (snippetCode: string) => {
    setContent((prev) => {
      const trimmed = prev.trimEnd();
      return trimmed ? `${trimmed}\n\n${snippetCode}\n` : `${snippetCode}\n`;
    });
  };

  const handleLoadDefault = () => {
    setContent(DEFAULT_HTACCESS);
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(content);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
      onNotify?.('Copied', '.htaccess directives copied to clipboard.', 'success');
    } catch {
      onNotify?.('Copy Failed', 'Could not access clipboard.', 'error');
    }
  };

  const handleDownload = () => {
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = '.htaccess';
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleSave = async () => {
    if (overLimit) {
      onNotify?.('Too Large', '.htaccess exceeds the 64 KB limit.', 'error');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const res = await fetch('/api/admin/seo/htaccess', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ content }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || 'Failed to save .htaccess configuration.');
      setSavedContent(content);
      setUpdatedAt(typeof data.updatedAt === 'string' ? data.updatedAt : new Date().toISOString());
      onNotify?.('Saved', '.htaccess configuration saved successfully.', 'success');
    } catch (err) {
      const msg = (err as Error)?.message || 'Failed to save .htaccess configuration.';
      setError(msg);
      onNotify?.('Save Failed', msg, 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="p-6 rounded-3xl bg-slate-50/80 border border-slate-200 flex flex-col gap-5 shadow-2xs">
      {/* Header */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4 border-b border-slate-200/80 pb-4">
        <div className="flex items-start gap-3">
          <div className="w-9 h-9 rounded-xl bg-primary/50 text-primary border border-primary/70 flex items-center justify-center shrink-0">
            <FileCode2 className="w-4 h-4" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-sm font-extrabold text-slate-900 m-0">.htaccess Configuration</h3>
              {isDirty ? (
                <span className="text-[10px] font-extrabold uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-amber-100 text-amber-800 border border-amber-200">
                  Unsaved Changes
                </span>
              ) : isConfigured ? (
                <span className="text-[10px] font-extrabold uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-200">
                  Configured
                </span>
              ) : (
                <span className="text-[10px] font-extrabold uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-slate-200/80 text-slate-700 border border-slate-300/70">
                  Not Configured
                </span>
              )}
            </div>
            <p className="text-xs text-slate-500 m-0 mt-0.5">
              Per-site Apache / LiteSpeed rules and redirects.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void loadConfig()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 hover:bg-emerald-100 transition-colors cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
          <button
            type="button"
            onClick={handleLoadDefault}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold bg-white text-slate-700 border border-slate-200 hover:bg-slate-100 transition-colors cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Load Default
          </button>
          <button
            type="button"
            onClick={() => void handleCopy()}
            disabled={!content}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold bg-white text-slate-700 border border-slate-200 hover:bg-slate-100 transition-colors cursor-pointer disabled:opacity-50"
          >
            {copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
            {copied ? 'Copied' : 'Copy'}
          </button>
          <button
            type="button"
            onClick={handleDownload}
            disabled={!content}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold bg-white text-slate-700 border border-slate-200 hover:bg-slate-100 transition-colors cursor-pointer disabled:opacity-50"
          >
            <Download className="w-3.5 h-3.5" />
            Download
          </button>
          <button
            type="button"
            onClick={() => void handleSave()}
            disabled={saving || overLimit}
            className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-xl text-xs font-extrabold bg-primary text-white hover:bg-primary/90 border-none transition-colors cursor-pointer shadow-xs disabled:opacity-50"
          >
            <Save className="w-3.5 h-3.5" />
            {saving ? 'Saving...' : 'Save .htaccess'}
          </button>
        </div>
      </div>

      {error && (
        <div role="alert" className="text-xs font-semibold text-red-700 bg-red-50 border border-red-200 rounded-xl px-4 py-2.5">
          {error}
        </div>
      )}

      {/* Quick-Insert Snippets */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-[11px] font-extrabold uppercase tracking-wider text-slate-600">
            Quick-Insert Snippets
          </span>
          <span className="text-[11px] text-slate-500">
            Appends rules without overwriting existing content
          </span>
        </div>
        <div className="flex flex-wrap gap-2">
          {SNIPPETS.map((snippet) => (
            <button
              key={snippet.label}
              type="button"
              onClick={() => handleAppendSnippet(snippet.code)}
              className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-slate-50 hover:bg-indigo-50 text-slate-700 hover:text-indigo-700 border border-slate-200 hover:border-indigo-200 transition-colors cursor-pointer"
            >
              {snippet.label}
            </button>
          ))}
        </div>
      </div>

      {/* Editor */}
      <div className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <label htmlFor="htaccess-directives-editor" className="text-[11px] font-extrabold uppercase tracking-wider text-slate-600">
            .htaccess Directives
          </label>
          <span className={`text-[11px] font-medium ${overLimit ? 'text-red-600 font-bold' : 'text-slate-500'}`}>
            {lineCount} lines · {formatBytes(byteSize)} / 64 KB
            <span className="mx-2 text-slate-300">|</span>
            LAST UPDATED: {formatDateTime(updatedAt)}
          </span>
        </div>
        <textarea
          id="htaccess-directives-editor"
          value={content}
          onChange={(e) => setContent(e.target.value)}
          rows={12}
          spellCheck={false}
          placeholder={`# Click "Load Default" or use the quick-insert buttons above\n# to build your site's .htaccess rules.`}
          className="w-full p-4 rounded-2xl border border-slate-200 bg-white font-mono text-xs leading-relaxed text-slate-800 placeholder:text-slate-400 outline-none focus:border-primary resize-y"
        />
      </div>

      {/* Informational Notice */}
      <div className="rounded-2xl bg-sky-50 border border-sky-200/80 px-4 py-3 flex items-start gap-2.5 text-xs text-sky-900 leading-relaxed">
        <Info className="w-4 h-4 text-sky-600 shrink-0 mt-0.5" />
        <p className="m-0">
          <strong>Static server config:</strong> <code>.htaccess</code> is a static server configuration file rather than a dynamic crawl index, so no auto-refresh button is needed — use <strong>Save .htaccess</strong> after editing and <strong>Load Default</strong> or the quick-insert buttons as needed. <strong>Note for Next.js SSR / Node.js deployments</strong> (such as Hostinger Node.js or Vercel): <code>.htaccess</code> is ignored when running SSR, webhooks, or API routes. In that setup, manage static redirects, rewrites, and headers inside <code>next.config.mjs</code> and dynamic logic inside <code>src/proxy.ts</code> (middleware).
        </p>
      </div>
    </div>
  );
}
