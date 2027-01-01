'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Copy,
  Download,
  Edit2,
  ExternalLink,
  Eye,
  EyeOff,
  FileText,
  Maximize2,
  Minimize2,
  Plus,
  RefreshCw,
  Save,
  Trash2,
  X,
} from 'lucide-react';
import { Switch } from '@/components/ui/switch';
import ConfirmModal, { type ConfirmModalConfig } from '@/components/ui/ConfirmModal';
import type {
  LlmsTxtApiResponse,
  LlmsTxtConfig,
  LlmsTxtCustomLink,
  LlmsTxtSectionToggles,
  LlmsTxtStats,
} from '@/lib/aiTxtTypes';

interface LlmsTxtConfigCardProps {
  onNotify?: (
    title: string,
    message: string,
    type?: 'success' | 'warning' | 'error' | 'info'
  ) => void;
  syncKey?: number;
  onStatusChange?: (status: { enabled: boolean }) => void;
}

const DEFAULT_SECTIONS: LlmsTxtSectionToggles = {
  pages: true,
  hajjPackages: true,
  umrahPackages: true,
  visaServices: true,
  guides: true,
  blogPosts: true,
  faqs: true,
};

const SECTION_META: Array<{
  key: keyof LlmsTxtSectionToggles;
  label: string;
  description: string;
}> = [
  { key: 'pages', label: 'Pages', description: 'Published CMS pages' },
  { key: 'hajjPackages', label: 'Hajj', description: 'Active Hajj packages' },
  { key: 'umrahPackages', label: 'Umrah', description: 'Active Umrah packages' },
  { key: 'visaServices', label: 'Visa', description: 'Saudi visa services' },
  { key: 'guides', label: 'Guides', description: 'Hajj & Umrah guides' },
  { key: 'blogPosts', label: 'Blog', description: 'Published articles' },
  { key: 'faqs', label: 'FAQs', description: 'Blog & guide FAQs' },
];

const AUTO_REFRESH_SECONDS = 300;

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  return `${(bytes / 1024).toFixed(2)} KB`;
}

function formatTimestamp(iso: string | null | undefined): string {
  if (!iso) return 'Never';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'Never';
  return d.toLocaleString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function configsEqual(a: LlmsTxtConfig | null, b: LlmsTxtConfig | null): boolean {
  if (!a || !b) return false;
  return (
    a.enabled === b.enabled &&
    a.siteTitle === b.siteTitle &&
    a.summary === b.summary &&
    a.additionalNotes === b.additionalNotes &&
    a.maxLinksPerSection === b.maxLinksPerSection &&
    a.sections.pages === b.sections.pages &&
    a.sections.hajjPackages === b.sections.hajjPackages &&
    a.sections.umrahPackages === b.sections.umrahPackages &&
    a.sections.visaServices === b.sections.visaServices &&
    a.sections.guides === b.sections.guides &&
    a.sections.blogPosts === b.sections.blogPosts &&
    a.sections.faqs === b.sections.faqs &&
    JSON.stringify(a.customLinks || []) === JSON.stringify(b.customLinks || []) &&
    JSON.stringify(a.excludedPaths || []) === JSON.stringify(b.excludedPaths || [])
  );
}

export default function LlmsTxtConfigCard({
  onNotify,
  syncKey = 0,
  onStatusChange,
}: LlmsTxtConfigCardProps) {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [permissionDenied, setPermissionDenied] = useState(false);

  const [savedConfig, setSavedConfig] = useState<LlmsTxtConfig | null>(null);
  const [draft, setDraft] = useState<LlmsTxtConfig | null>(null);
  const [content, setContent] = useState<string>('');
  const [stats, setStats] = useState<LlmsTxtStats | null>(null);
  const [endpoint, setEndpoint] = useState<LlmsTxtApiResponse['endpoint'] | null>(null);

  const [showOutput, setShowOutput] = useState(true);
  const [expandedOutput, setExpandedOutput] = useState(false);
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [copiedContent, setCopiedContent] = useState(false);
  const [autoRefresh, setAutoRefresh] = useState(true);
  const [countdown, setCountdown] = useState(AUTO_REFRESH_SECONDS);
  const [lastRefreshedAt, setLastRefreshedAt] = useState<string | null>(null);
  const [confirmConfig, setConfirmConfig] = useState<ConfirmModalConfig | null>(null);

  // Custom links form state
  const [showLinkForm, setShowLinkForm] = useState(false);
  const [editingLinkId, setEditingLinkId] = useState<string | null>(null);
  const [linkTitle, setLinkTitle] = useState('');
  const [linkUrl, setLinkUrl] = useState('');
  const [linkDescription, setLinkDescription] = useState('');
  const [linkError, setLinkError] = useState<string | null>(null);

  // Excluded paths form state
  const [newExcludedPath, setNewExcludedPath] = useState('');
  const [excludedError, setExcludedError] = useState<string | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const dirtyRef = useRef(false);

  const isDirty = useMemo(() => !configsEqual(savedConfig, draft), [savedConfig, draft]);

  useEffect(() => {
    dirtyRef.current = isDirty;
  }, [isDirty]);

  const notify = useCallback(
    (title: string, message: string, type: 'success' | 'warning' | 'error' | 'info' = 'success') => {
      onNotify?.(title, message, type);
    },
    [onNotify]
  );

  const applyResponse = useCallback((data: LlmsTxtApiResponse, preserveDraftIfDirty = false) => {
    setSavedConfig(data.config);
    setDraft((prev) => {
      if (preserveDraftIfDirty && dirtyRef.current && prev) return prev;
      return {
        ...data.config,
        sections: { ...DEFAULT_SECTIONS, ...data.config.sections },
        customLinks: Array.isArray(data.config.customLinks) ? data.config.customLinks : [],
        excludedPaths: Array.isArray(data.config.excludedPaths) ? data.config.excludedPaths : [],
      };
    });
    setContent(data.content);
    setStats(data.stats);
    setEndpoint(data.endpoint);
    setLastRefreshedAt(new Date().toISOString());
    setCountdown(AUTO_REFRESH_SECONDS);
  }, []);

  const loadConfig = useCallback(
    async (opts?: { silent?: boolean; preserveDraft?: boolean }) => {
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;

      if (!opts?.silent) {
        setLoading(true);
      } else {
        setRefreshing(true);
      }
      setError(null);

      try {
        const res = await fetch('/api/admin/seo/llms-txt', {
          method: 'GET',
          signal: controller.signal,
          cache: 'no-store',
        });

        if (res.status === 401 || res.status === 403) {
          setPermissionDenied(true);
          setError('You do not have permission to manage LLMs.txt settings.');
          return;
        }

        const data = await res.json().catch(() => null);
        if (!res.ok || !data?.success) {
          setError(data?.error || 'Failed to load LLMs.txt configuration.');
          return;
        }

        setPermissionDenied(false);
        applyResponse(data as LlmsTxtApiResponse, Boolean(opts?.preserveDraft));
      } catch (err) {
        if ((err as Error)?.name === 'AbortError') return;
        setError('Unable to reach LLMs.txt API. Please try again.');
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [applyResponse]
  );

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadConfig();
    }, 0);
    return () => {
      window.clearTimeout(timer);
      abortRef.current?.abort();
    };
  }, [loadConfig]);

  useEffect(() => {
    if (syncKey <= 0) return;
    const timer = window.setTimeout(() => {
      void loadConfig({ silent: true, preserveDraft: false });
    }, 0);
    return () => window.clearTimeout(timer);
  }, [syncKey, loadConfig]);

  useEffect(() => {
    if (!savedConfig) return;
    onStatusChange?.({ enabled: Boolean(savedConfig.enabled) });
  }, [savedConfig, onStatusChange]);

  // Auto-refresh timer (pauses on hidden tab, refreshes when visible again)
  useEffect(() => {
    if (!autoRefresh || loading || permissionDenied) return;

    const timer = window.setInterval(() => {
      if (document.hidden) return;
      setCountdown((prev) => {
        if (prev <= 1) {
          loadConfig({ silent: true, preserveDraft: true });
          return AUTO_REFRESH_SECONDS;
        }
        return prev - 1;
      });
    }, 1000);

    const handleVisibility = () => {
      if (!document.hidden) {
        loadConfig({ silent: true, preserveDraft: true });
      }
    };

    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [autoRefresh, loading, permissionDenied, loadConfig]);

  const handleManualRefresh = async () => {
    if (refreshing || loading) return;
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setRefreshing(true);
    setError(null);

    try {
      const res = await fetch('/api/admin/seo/llms-txt', {
        method: 'POST',
        signal: controller.signal,
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.success) {
        setError(data?.error || 'Failed to refresh LLMs.txt output.');
        notify('Refresh Failed', data?.error || 'Failed to refresh LLMs.txt output.', 'error');
        return;
      }
      applyResponse(data as LlmsTxtApiResponse, true);
      notify('LLMs.txt Refreshed', 'Generated fresh Markdown output from live database records.', 'success');
    } catch (err) {
      if ((err as Error)?.name === 'AbortError') return;
      setError('Unable to refresh LLMs.txt output.');
    } finally {
      if (!controller.signal.aborted) {
        setRefreshing(false);
      }
    }
  };

  const handleSave = async (override?: Partial<LlmsTxtConfig>) => {
    if (!draft) return;
    const payload = { ...draft, ...(override ?? {}) };
    setSaving(true);
    setError(null);

    try {
      const res = await fetch('/api/admin/seo/llms-txt', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          enabled: payload.enabled,
          siteTitle: payload.siteTitle,
          summary: payload.summary,
          additionalNotes: payload.additionalNotes,
          sections: payload.sections,
          maxLinksPerSection: payload.maxLinksPerSection,
          customLinks: payload.customLinks || [],
          excludedPaths: payload.excludedPaths || [],
        }),
      });

      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.success) {
        const msg = data?.error || 'Failed to save LLMs.txt configuration.';
        setError(msg);
        notify('Save Failed', msg, 'error');
        return;
      }

      applyResponse(data as LlmsTxtApiResponse, false);
      notify('LLMs.txt Saved', 'Configuration saved and /llms.txt output updated.', 'success');
    } catch {
      setError('Network error while saving LLMs.txt configuration.');
      notify('Save Failed', 'Network error while saving LLMs.txt configuration.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleEnabled = (checked: boolean) => {
    if (!draft) return;
    if (!checked && savedConfig?.enabled) {
      setConfirmConfig({
        title: 'Disable /llms.txt?',
        message:
          'Disabling LLMs.txt causes /llms.txt to return HTTP 404 until you enable it again. Your saved configuration will be preserved.',
        confirmText: 'Yes, Disable',
        variant: 'warning',
        onConfirm: async () => {
          setDraft((prev) => (prev ? { ...prev, enabled: false } : prev));
          await handleSave({ enabled: false });
        },
      });
      return;
    }
    setDraft((prev) => (prev ? { ...prev, enabled: checked } : prev));
  };

  const handleCopyUrl = async () => {
    if (!endpoint?.publicUrl) return;
    try {
      await navigator.clipboard.writeText(endpoint.publicUrl);
      setCopiedUrl(true);
      notify('Copied', 'LLMs.txt URL copied to clipboard.', 'success');
      window.setTimeout(() => setCopiedUrl(false), 1800);
    } catch {
      notify('Copy Failed', 'Could not access clipboard. Please copy the URL manually.', 'warning');
    }
  };

  const handleCopyContent = async () => {
    try {
      await navigator.clipboard.writeText(content);
      setCopiedContent(true);
      notify('Copied', 'LLMs.txt content copied to clipboard.', 'success');
      window.setTimeout(() => setCopiedContent(false), 1800);
    } catch {
      notify('Copy Failed', 'Could not access clipboard.', 'warning');
    }
  };

  const handleDownload = () => {
    const blob = new Blob([content], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'llms.txt';
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const resetLinkForm = () => {
    setShowLinkForm(false);
    setEditingLinkId(null);
    setLinkTitle('');
    setLinkUrl('');
    setLinkDescription('');
    setLinkError(null);
  };

  const handleOpenEditLink = (item: LlmsTxtCustomLink) => {
    setEditingLinkId(item.id);
    setLinkTitle(item.title);
    setLinkUrl(item.url);
    setLinkDescription(item.description || '');
    setLinkError(null);
    setShowLinkForm(true);
  };

  const handleSubmitLink = (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft) return;
    const title = linkTitle.trim();
    const url = linkUrl.trim();
    const description = linkDescription.trim();

    if (!title) {
      setLinkError('Link title is required.');
      return;
    }
    if (!url || (!url.startsWith('/') && !/^https?:\/\//i.test(url))) {
      setLinkError('URL must start with "/" (relative) or "https://" / "http://".');
      return;
    }
    if (url.includes('..')) {
      setLinkError('URL cannot contain directory traversal ("..").');
      return;
    }

    const current = Array.isArray(draft.customLinks) ? draft.customLinks : [];
    const entry: LlmsTxtCustomLink = {
      id: editingLinkId || `link_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      title,
      url,
      ...(description ? { description } : {}),
    };

    const next = editingLinkId
      ? current.map((item) => (item.id === editingLinkId ? entry : item))
      : [...current, entry];

    setDraft({ ...draft, customLinks: next });
    resetLinkForm();
  };

  const handleRemoveLink = (id: string) => {
    if (!draft) return;
    setDraft({
      ...draft,
      customLinks: (draft.customLinks || []).filter((item) => item.id !== id),
    });
  };

  const handleAddExcludedPath = (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft) return;
    const raw = newExcludedPath.trim();
    if (!raw.startsWith('/')) {
      setExcludedError('Path must start with "/".');
      return;
    }
    if (raw.includes('..')) {
      setExcludedError('Path cannot contain directory traversal ("..").');
      return;
    }
    const current = Array.isArray(draft.excludedPaths) ? draft.excludedPaths : [];
    if (current.includes(raw)) {
      setExcludedError('This path is already excluded.');
      return;
    }
    setDraft({ ...draft, excludedPaths: [...current, raw] });
    setNewExcludedPath('');
    setExcludedError(null);
  };

  const handleRemoveExcludedPath = (path: string) => {
    if (!draft) return;
    setDraft({
      ...draft,
      excludedPaths: (draft.excludedPaths || []).filter((p) => p !== path),
    });
  };

  const outputLines = useMemo(() => content.replace(/\n$/, '').split('\n'), [content]);

  if (loading && !draft) {
    return (
      <section
        aria-label="LLMs.txt Configuration"
        className="p-6 rounded-3xl bg-slate-50/80 border border-slate-200 flex flex-col gap-4 shadow-2xs"
      >
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 rounded-xl bg-emerald-500/10 text-emerald-700 flex items-center justify-center">
            <FileText className="w-4 h-4" />
          </div>
          <div className="h-4 w-48 rounded bg-slate-200 animate-pulse" />
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-16 rounded-xl bg-white border border-slate-200 animate-pulse" />
          ))}
        </div>
        <div className="h-32 rounded-xl bg-white border border-slate-200 animate-pulse" />
      </section>
    );
  }

  return (
    <section
      aria-labelledby="llms-txt-heading"
      className="p-6 rounded-3xl bg-slate-50/80 border border-slate-200 flex flex-col gap-5 shadow-2xs"
    >
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 border-b border-slate-200/80 pb-4">
        <div className="flex items-start gap-3 min-w-0">
          <div className="w-9 h-9 shrink-0 rounded-xl bg-emerald-500/10 text-emerald-700 flex items-center justify-center border border-emerald-200/70">
            <FileText className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h3 id="llms-txt-heading" className="text-sm font-bold text-slate-900 m-0">
                LLMs.txt Configuration
              </h3>
              <span
                className={`text-[10px] font-extrabold uppercase px-2.5 py-0.5 rounded-full border ${
                  draft?.enabled
                    ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                    : 'bg-amber-50 text-amber-800 border-amber-200'
                }`}
              >
                {draft?.enabled ? 'Enabled' : 'Disabled'}
              </span>
              {isDirty ? (
                <span className="text-[10px] font-extrabold uppercase px-2.5 py-0.5 rounded-full border bg-amber-50 text-amber-800 border-amber-200">
                  Pending Changes
                </span>
              ) : (
                <span className="text-[10px] font-extrabold uppercase px-2.5 py-0.5 rounded-full border bg-slate-100 text-slate-700 border-slate-200">
                  Synced
                </span>
              )}
              {endpoint && (
                <span
                  className={`text-[10px] font-extrabold uppercase px-2.5 py-0.5 rounded-full border ${
                    endpoint.servesStatus === 200
                      ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                      : 'bg-slate-100 text-slate-600 border-slate-200'
                  }`}
                >
                  HTTP {endpoint.servesStatus}
                </span>
              )}
            </div>
            <p className="text-[11px] text-slate-600 m-0 mt-1">
              Manage AI discovery links and publish a structured Markdown summary at{' '}
              <code className="font-mono text-slate-800">/llms.txt</code>.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => setAutoRefresh((v) => !v)}
            className={`px-2.5 py-1.5 rounded-xl border text-[11px] font-bold transition-colors cursor-pointer ${
              autoRefresh
                ? 'bg-white border-emerald-200 text-emerald-800'
                : 'bg-slate-100 border-slate-200 text-slate-600'
            }`}
            title="Toggle automatic status refresh every 5 minutes"
          >
            Auto: {autoRefresh ? `${countdown}s` : 'Off'}
          </button>

          <button
            type="button"
            disabled={refreshing || permissionDenied}
            onClick={handleManualRefresh}
            className="px-3 py-1.5 rounded-xl bg-white border border-emerald-300 text-emerald-800 text-xs font-bold hover:bg-emerald-50 transition-colors flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            {refreshing ? 'Refreshing...' : 'Refresh'}
          </button>

          <div className="flex items-center gap-2 pl-1">
            <Switch
              id="llms-txt-enabled-toggle"
              checked={Boolean(draft?.enabled)}
              disabled={saving || permissionDenied}
              onChange={handleToggleEnabled}
            />
          </div>
        </div>
      </div>

      {/* Error / Permission Banner */}
      {error && (
        <div
          role="alert"
          className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-800 text-xs font-semibold flex items-center gap-2"
        >
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Canonical Endpoint Bar */}
      <div>
        <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
          <label htmlFor="llms-txt-endpoint" className="text-xs font-bold text-slate-700">
            Canonical LLMs.txt Endpoint
          </label>
          <span className="text-[10px] font-extrabold text-slate-500 uppercase tracking-wide">
            Type: Text/Markdown; Charset=UTF-8
          </span>
        </div>
        <div className="flex items-center gap-2">
          <input
            id="llms-txt-endpoint"
            type="text"
            readOnly
            value={endpoint?.publicUrl || '/llms.txt'}
            className="flex-1 min-w-0 bg-white border border-slate-300 rounded-xl px-3.5 py-2.5 text-xs font-mono font-semibold text-slate-800 select-all outline-none"
          />
          <button
            type="button"
            onClick={handleCopyUrl}
            className="px-3 py-2.5 bg-white border border-slate-300 hover:bg-slate-100 rounded-xl text-slate-700 text-xs font-bold transition-colors flex items-center gap-1.5 cursor-pointer shrink-0"
            title="Copy LLMs.txt URL"
          >
            {copiedUrl ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
            {copiedUrl ? 'Copied' : 'Copy'}
          </button>
          <a
            href="/llms.txt"
            target="_blank"
            rel="noopener noreferrer"
            aria-label="Open /llms.txt in a new tab"
            className="p-2.5 bg-primary hover:bg-slate-800 text-white rounded-xl transition-colors flex items-center justify-center shrink-0"
            title="View /llms.txt"
          >
            <ExternalLink className="w-4 h-4" />
          </a>
        </div>
      </div>

      {/* Compact Stats Grid */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="p-3 bg-white rounded-xl border border-slate-200/80">
          <span className="text-[10px] font-bold text-slate-500 uppercase block mb-0.5">Indexed Links</span>
          <span className="text-sm font-extrabold text-slate-900 font-mono">
            {stats?.totalLinks ?? 0}
          </span>
        </div>
        <div className="p-3 bg-white rounded-xl border border-slate-200/80">
          <span className="text-[10px] font-bold text-slate-500 uppercase block mb-0.5">File Size (UTF-8)</span>
          <span className="text-sm font-extrabold text-slate-900 font-mono">
            {formatBytes(stats?.utf8Bytes ?? 0)}
          </span>
        </div>
        <div className="p-3 bg-white rounded-xl border border-slate-200/80">
          <span className="text-[10px] font-bold text-slate-500 uppercase block mb-0.5">Total Lines</span>
          <span className="text-sm font-extrabold text-slate-900 font-mono">
            {stats?.totalLines ?? 0}
          </span>
        </div>
        <div className="p-3 bg-white rounded-xl border border-slate-200/80">
          <span className="text-[10px] font-bold text-slate-500 uppercase block mb-0.5">Last Generated</span>
          <span
            className="text-xs font-semibold text-slate-700 block truncate"
            title={formatTimestamp(draft?.lastGeneratedAt || lastRefreshedAt)}
          >
            {formatTimestamp(draft?.lastGeneratedAt || lastRefreshedAt)}
          </span>
        </div>
      </div>

      {/* Metadata Inputs */}
      {draft && (
        <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
          <div className="md:col-span-3">
            <label htmlFor="llms-site-title" className="block text-xs font-bold text-slate-700 mb-1">
              Heading / Site Title
            </label>
            <input
              id="llms-site-title"
              type="text"
              maxLength={160}
              disabled={permissionDenied}
              value={draft.siteTitle}
              onChange={(e) => setDraft({ ...draft, siteTitle: e.target.value })}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-medium text-slate-800 outline-none focus:border-primary"
            />
          </div>
          <div>
            <label htmlFor="llms-max-links" className="block text-xs font-bold text-slate-700 mb-1">
              Max Links / Section
            </label>
            <input
              id="llms-max-links"
              type="number"
              min={1}
              max={1000}
              disabled={permissionDenied}
              value={draft.maxLinksPerSection}
              onChange={(e) =>
                setDraft({
                  ...draft,
                  maxLinksPerSection: Math.min(100, Math.max(1, Number(e.target.value) || 1)),
                })
              }
              className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-mono font-semibold text-slate-800 outline-none focus:border-primary"
            />
          </div>
          <div className="md:col-span-4">
            <label htmlFor="llms-summary" className="block text-xs font-bold text-slate-700 mb-1">
              AI Summary / Context Note
            </label>
            <input
              id="llms-summary"
              type="text"
              maxLength={600}
              disabled={permissionDenied}
              value={draft.summary}
              onChange={(e) => setDraft({ ...draft, summary: e.target.value })}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-medium text-slate-800 outline-none focus:border-primary"
            />
          </div>
          <div className="md:col-span-4">
            <label htmlFor="llms-notes" className="block text-xs font-bold text-slate-700 mb-1">
              Additional Markdown Notes (Optional)
            </label>
            <textarea
              id="llms-notes"
              rows={2}
              maxLength={2000}
              disabled={permissionDenied}
              value={draft.additionalNotes}
              onChange={(e) => setDraft({ ...draft, additionalNotes: e.target.value })}
              placeholder="Optional public context included under the summary quote in /llms.txt..."
              className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-medium text-slate-800 outline-none focus:border-primary resize-y"
            />
          </div>
        </div>
      )}

      {/* Content Type Checkboxes */}
      {draft && (
        <div className="p-4 rounded-2xl bg-white border border-slate-200 flex flex-col gap-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-800">Included Content Types</span>
            <span className="text-[10px] font-bold text-slate-500 uppercase">Live Database Links</span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2.5">
            {SECTION_META.map((sec) => {
              const count = stats?.sectionCounts?.[sec.key] ?? 0;
              const checked = Boolean(draft.sections[sec.key]);
              return (
                <label
                  key={sec.key}
                  className={`flex items-start gap-2 p-2.5 rounded-xl border cursor-pointer transition-colors ${
                    checked
                      ? 'bg-emerald-50/60 border-emerald-200 text-slate-900'
                      : 'bg-slate-50 border-slate-200 text-slate-600'
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    disabled={permissionDenied}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        sections: { ...draft.sections, [sec.key]: e.target.checked },
                      })
                    }
                    className="mt-0.5 accent-primary cursor-pointer"
                  />
                  <span className="min-w-0">
                    <span className="text-xs font-bold block leading-tight">{sec.label}</span>
                    <span className="text-[10px] font-mono text-slate-500">{count} links</span>
                  </span>
                </label>
              );
            })}
          </div>
        </div>
      )}

      {/* Custom LLMs.txt Links CRUD */}
      {draft && (
        <div className="p-4 rounded-2xl bg-white border border-slate-200 flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <span className="text-xs font-bold text-slate-800 block">
                Custom LLMs.txt Links{' '}
                <span className="text-[10px] font-mono text-slate-500">
                  ({(draft.customLinks || []).length})
                </span>
              </span>
              <span className="text-[11px] text-slate-500">
                Add highlighted relative (<code className="font-mono">/path</code>) or absolute (<code className="font-mono">https://...</code>) links rendered under <code className="font-mono">## Custom Links</code>.
              </span>
            </div>
            <button
              type="button"
              disabled={permissionDenied}
              onClick={() => {
                resetLinkForm();
                setShowLinkForm(true);
              }}
              className="px-3 py-1.5 rounded-xl bg-primary hover:bg-slate-800 text-white text-xs font-bold flex items-center gap-1 cursor-pointer disabled:opacity-50"
            >
              <Plus className="w-3.5 h-3.5" />
              Add Link
            </button>
          </div>

          {showLinkForm && (
            <form
              onSubmit={handleSubmitLink}
              className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 flex flex-col gap-2.5"
            >
              <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
                <div>
                  <label htmlFor="llms-link-title" className="block text-[11px] font-bold text-slate-700 mb-1">
                    Title
                  </label>
                  <input
                    id="llms-link-title"
                    type="text"
                    value={linkTitle}
                    onChange={(e) => setLinkTitle(e.target.value)}
                    placeholder="e.g. Hajj 2027 FAQ"
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs outline-none focus:border-primary"
                  />
                </div>
                <div>
                  <label htmlFor="llms-link-url" className="block text-[11px] font-bold text-slate-700 mb-1">
                    URL or Relative Path
                  </label>
                  <input
                    id="llms-link-url"
                    type="text"
                    value={linkUrl}
                    onChange={(e) => setLinkUrl(e.target.value)}
                    placeholder="/hajj-packages or https://..."
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-mono outline-none focus:border-primary"
                  />
                </div>
                <div>
                  <label htmlFor="llms-link-desc" className="block text-[11px] font-bold text-slate-700 mb-1">
                    Description (Optional)
                  </label>
                  <input
                    id="llms-link-desc"
                    type="text"
                    value={linkDescription}
                    onChange={(e) => setLinkDescription(e.target.value)}
                    placeholder="Short summary for LLMs"
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs outline-none focus:border-primary"
                  />
                </div>
              </div>
              {linkError && (
                <p role="alert" className="m-0 text-[11px] font-semibold text-red-700">
                  {linkError}
                </p>
              )}
              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={resetLinkForm}
                  className="px-3 py-1.5 rounded-xl bg-white border border-slate-300 text-xs font-bold text-slate-700 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-3 py-1.5 rounded-xl bg-primary text-white text-xs font-bold cursor-pointer"
                >
                  {editingLinkId ? 'Update Link' : 'Save Link'}
                </button>
              </div>
            </form>
          )}

          {(draft.customLinks || []).length === 0 ? (
            <div className="p-3 rounded-xl bg-slate-50 border border-dashed border-slate-200 text-center text-xs text-slate-500">
              No custom links added yet.
            </div>
          ) : (
            <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden">
              {(draft.customLinks || []).map((item) => (
                <div
                  key={item.id}
                  className="px-3 py-2.5 bg-white flex flex-wrap items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <span className="text-xs font-bold text-slate-800 block truncate">{item.title}</span>
                    <code className="text-[11px] font-mono text-slate-600 block truncate">{item.url}</code>
                    {item.description && (
                      <span className="text-[10px] text-slate-500 block truncate">{item.description}</span>
                    )}
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      disabled={permissionDenied}
                      onClick={() => handleOpenEditLink(item)}
                      aria-label={`Edit ${item.title}`}
                      className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-600 cursor-pointer"
                    >
                      <Edit2 className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={permissionDenied}
                      onClick={() => handleRemoveLink(item.id)}
                      aria-label={`Remove ${item.title}`}
                      className="p-1.5 rounded-lg hover:bg-red-50 text-red-600 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Exclude Paths from LLMs.txt */}
      {draft && (
        <div className="p-4 rounded-2xl bg-white border border-slate-200 flex flex-col gap-3">
          <div>
            <span className="text-xs font-bold text-slate-800 block">Exclude Paths from LLMs.txt</span>
            <span className="text-[11px] text-slate-500">
              Paths filtered out from automatically extracted database link sections.
            </span>
          </div>
          <form onSubmit={handleAddExcludedPath} className="flex flex-col sm:flex-row gap-2">
            <input
              type="text"
              value={newExcludedPath}
              onChange={(e) => setNewExcludedPath(e.target.value)}
              placeholder="/private/ or /thank-you"
              disabled={permissionDenied}
              className="flex-1 px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-mono outline-none focus:border-primary"
            />
            <button
              type="submit"
              disabled={permissionDenied}
              className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-900 text-white text-xs font-bold cursor-pointer disabled:opacity-50 shrink-0"
            >
              Add Path
            </button>
          </form>
          {excludedError && (
            <p role="alert" className="m-0 text-[11px] font-semibold text-red-700">
              {excludedError}
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            {(draft.excludedPaths || []).length === 0 ? (
              <span className="text-[11px] text-slate-400">No excluded paths configured.</span>
            ) : (
              (draft.excludedPaths || []).map((path) => (
                <span
                  key={path}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border bg-slate-50 border-slate-200 text-[11px] font-mono text-slate-800"
                >
                  <span>{path}</span>
                  <button
                    type="button"
                    disabled={permissionDenied}
                    onClick={() => handleRemoveExcludedPath(path)}
                    aria-label={`Remove ${path}`}
                    className="text-slate-400 hover:text-red-600 cursor-pointer"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </span>
              ))
            )}
          </div>
        </div>
      )}

      {/* Effective Output Box */}
      <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
        <div className="px-4 py-2.5 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2 bg-slate-50/60">
          <div className="flex items-center gap-2">
            <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-600">
              Effective LLMs.txt Output
            </span>
            <span className="text-[10px] font-mono text-slate-500">
              {stats?.totalLines ?? 0} lines · {formatBytes(stats?.utf8Bytes ?? 0)}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={handleCopyContent}
              className="px-2.5 py-1 rounded-lg bg-white border border-slate-200 hover:bg-slate-100 text-[11px] font-bold text-slate-700 flex items-center gap-1 cursor-pointer"
            >
              {copiedContent ? <Check className="w-3 h-3 text-emerald-600" /> : <Copy className="w-3 h-3" />}
              {copiedContent ? 'Copied' : 'Copy Content'}
            </button>
            <button
              type="button"
              onClick={handleDownload}
              className="px-2.5 py-1 rounded-lg bg-white border border-slate-200 hover:bg-slate-100 text-[11px] font-bold text-slate-700 flex items-center gap-1 cursor-pointer"
            >
              <Download className="w-3 h-3" />
              Download
            </button>
            <button
              type="button"
              onClick={() => setExpandedOutput((v) => !v)}
              className="px-2.5 py-1 rounded-lg bg-white border border-slate-200 hover:bg-slate-100 text-[11px] font-bold text-slate-700 flex items-center gap-1 cursor-pointer"
            >
              {expandedOutput ? <Minimize2 className="w-3 h-3" /> : <Maximize2 className="w-3 h-3" />}
              {expandedOutput ? 'Collapse' : 'Expand'}
            </button>
            <button
              type="button"
              onClick={() => setShowOutput((v) => !v)}
              className="px-2.5 py-1 rounded-lg bg-white border border-slate-200 hover:bg-slate-100 text-[11px] font-bold text-slate-700 flex items-center gap-1 cursor-pointer"
            >
              {showOutput ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
              {showOutput ? 'Hide' : 'Show'}
            </button>
          </div>
        </div>

        {showOutput && (
          <div
            className={`overflow-auto font-mono text-[11px] leading-5 bg-slate-950 text-slate-100 p-3 ${
              expandedOutput ? 'max-h-[36rem]' : 'max-h-64'
            }`}
          >
            {outputLines.map((line, idx) => (
              <div key={idx} className="flex gap-3">
                <span className="select-none text-slate-500 text-right w-7 shrink-0">
                  {idx + 1}
                </span>
                <span className="whitespace-pre-wrap break-all">{line || ' '}</span>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Footer Actions */}
      <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
        <div className="text-[11px] text-slate-600 flex items-center gap-1.5">
          {isDirty ? (
            <>
              <AlertCircle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
              <span className="font-semibold text-amber-800">
                You have unsaved changes. Save to publish them to /llms.txt.
              </span>
            </>
          ) : (
            <>
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
              <span>All LLMs.txt settings are saved.</span>
            </>
          )}
        </div>
        <button
          type="button"
          disabled={saving || permissionDenied || !isDirty}
          onClick={() => handleSave()}
          className="px-4 py-2 rounded-xl bg-primary hover:bg-slate-800 text-white text-xs font-extrabold flex items-center gap-1.5 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
        >
          <Save className="w-3.5 h-3.5" />
          {saving ? 'Saving...' : 'Save Changes'}
        </button>
      </div>

      <ConfirmModal config={confirmConfig} onClose={() => setConfirmConfig(null)} />
    </section>
  );
}
