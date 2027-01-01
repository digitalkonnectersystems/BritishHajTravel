'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Download,
  Edit2,
  ExternalLink,
  Eye,
  EyeOff,
  History,
  Info,
  Maximize2,
  Minimize2,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  Shield,
  ShieldCheck,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { Switch } from '@/components/ui/switch';
import ConfirmModal, { type ConfirmModalConfig } from '@/components/ui/ConfirmModal';
import ModalPortal from '@/components/ui/ModalPortal';
import type {
  AiTxtAdminOverviewResponse,
  AiTxtCheckStatus,
  AiTxtConflict,
  AiTxtContentTypeSetting,
  AiTxtExcludedPathDto,
  AiTxtLogDto,
  AiTxtPermission,
  AiTxtPolicyMode,
  AiTxtPolicySettings,
  AiTxtRuleDto,
  AiTxtRuleType,
  AiTxtSettingsDto,
  AiTxtSpecificationId,
  AiTxtStats,
  AiTxtTriPolicy,
  AiTxtUnsupportedNotice,
  AiTxtValidationCheck,
} from '@/lib/aiTxtTypes';

interface AiTxtConfigCardProps {
  onNotify?: (
    title: string,
    message: string,
    type?: 'success' | 'warning' | 'error' | 'info'
  ) => void;
  syncKey?: number;
  onStatusChange?: (status: { enabled: boolean; migrationRequired: boolean }) => void;
}

const REFRESH_INTERVAL_OPTIONS = [60, 120, 300, 600] as const;

function formatBytes(bytes: number | null | undefined): string {
  if (bytes === null || bytes === undefined || !Number.isFinite(bytes)) return '0 B';
  if (bytes <= 0) return '0 B';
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

function statusPillClasses(status: AiTxtCheckStatus): string {
  switch (status) {
    case 'PASS':
      return 'bg-emerald-50 text-emerald-800 border-emerald-200';
    case 'WARNING':
      return 'bg-amber-50 text-amber-800 border-amber-200';
    case 'FAILED':
      return 'bg-red-50 text-red-800 border-red-200';
    case 'NOT_APPLICABLE':
    default:
      return 'bg-slate-100 text-slate-600 border-slate-200';
  }
}

function buildSettingsSnapshot(s: AiTxtSettingsDto | null): string {
  if (!s) return '';
  return JSON.stringify({
    enabled: s.enabled,
    specification: s.specification,
    policyMode: s.policyMode,
    websiteName: s.websiteName,
    websiteDescription: s.websiteDescription,
    contentOwner: s.contentOwner,
    contactEmail: s.contactEmail,
    attribution: s.attribution,
    copyrightNotice: s.copyrightNotice,
    licensingUrl: s.licensingUrl,
    privacyPolicyUrl: s.privacyPolicyUrl,
    termsUrl: s.termsUrl,
    policySettings: s.policySettings,
    contentTypeSettings: s.contentTypeSettings,
    customContent: s.customContent,
    autoRefreshEnabled: s.autoRefreshEnabled,
    refreshInterval: s.refreshInterval,
  });
}

export default function AiTxtConfigCard({
  onNotify,
  syncKey = 0,
  onStatusChange,
}: AiTxtConfigCardProps) {
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [validating, setValidating] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [previewLoading, setPreviewLoading] = useState(false);

  const [error, setError] = useState<string | null>(null);
  const [permissionDenied, setPermissionDenied] = useState(false);
  const [migrationRequired, setMigrationRequired] = useState(false);

  const [overview, setOverview] = useState<AiTxtAdminOverviewResponse | null>(null);
  const [savedSettings, setSavedSettings] = useState<AiTxtSettingsDto | null>(null);
  const [draft, setDraft] = useState<AiTxtSettingsDto | null>(null);
  const [rules, setRules] = useState<AiTxtRuleDto[]>([]);
  const [excludedPaths, setExcludedPaths] = useState<AiTxtExcludedPathDto[]>([]);
  const [stats, setStats] = useState<AiTxtStats | null>(null);
  const [conflicts, setConflicts] = useState<AiTxtConflict[]>([]);
  const [unsupportedNotices, setUnsupportedNotices] = useState<AiTxtUnsupportedNotice[]>([]);
  const [validationChecks, setValidationChecks] = useState<AiTxtValidationCheck[]>([]);
  const [draftPreviewContent, setDraftPreviewContent] = useState<string>('');
  const [draftPreviewStats, setDraftPreviewStats] = useState<AiTxtStats | null>(null);

  const [autoRefresh, setAutoRefresh] = useState(true);
  const [refreshInterval, setRefreshInterval] = useState<number>(300);
  const [countdown, setCountdown] = useState<number>(300);
  const [lastRefreshedAt, setLastRefreshedAt] = useState<string | null>(null);

  // Output viewer state
  const [outputTab, setOutputTab] = useState<'draft' | 'published'>('draft');
  const [showOutput, setShowOutput] = useState(true);
  const [expandedOutput, setExpandedOutput] = useState(false);
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [copiedContent, setCopiedContent] = useState(false);

  // Custom rule editor state
  const [showRuleForm, setShowRuleForm] = useState(false);
  const [editingRuleId, setEditingRuleId] = useState<number | null>(null);
  const [ruleName, setRuleName] = useState('');
  const [ruleType, setRuleType] = useState<AiTxtRuleType>('disallow');
  const [rulePath, setRulePath] = useState('');
  const [ruleContentType, setRuleContentType] = useState('all');
  const [rulePermission, setRulePermission] = useState<AiTxtPermission>('disallow');
  const [ruleDescription, setRuleDescription] = useState('');
  const [ruleError, setRuleError] = useState<string | null>(null);
  const [ruleBusy, setRuleBusy] = useState(false);

  // Excluded path form state
  const [newExcludedPath, setNewExcludedPath] = useState('');
  const [newExcludedReason, setNewExcludedReason] = useState('');
  const [excludedError, setExcludedError] = useState<string | null>(null);
  const [excludedBusy, setExcludedBusy] = useState(false);

  // History modal state
  const [historyOpen, setHistoryOpen] = useState(false);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyLogs, setHistoryLogs] = useState<AiTxtLogDto[]>([]);

  // Confirm modal
  const [confirmConfig, setConfirmConfig] = useState<ConfirmModalConfig | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const previewAbortRef = useRef<AbortController | null>(null);
  const dirtyRef = useRef(false);

  const isDirty = useMemo(
    () => Boolean(savedSettings && draft && buildSettingsSnapshot(savedSettings) !== buildSettingsSnapshot(draft)),
    [savedSettings, draft]
  );

  useEffect(() => {
    dirtyRef.current = isDirty;
  }, [isDirty]);

  const notify = useCallback(
    (title: string, message: string, type: 'success' | 'warning' | 'error' | 'info' = 'success') => {
      onNotify?.(title, message, type);
    },
    [onNotify]
  );

  const applyOverview = useCallback(
    (data: AiTxtAdminOverviewResponse, preserveDraftIfDirty = false) => {
      setOverview(data);
      setMigrationRequired(Boolean(data.migrationRequired));
      setSavedSettings(data.settings);
      setRules(data.rules || []);
      setExcludedPaths(data.excludedPaths || []);
      setStats(data.stats || null);
      setConflicts(data.conflicts || []);
      setUnsupportedNotices(data.unsupportedNotices || []);
      if (Array.isArray(data.settings.validationErrors) && data.settings.validationErrors.length > 0) {
        setValidationChecks(data.settings.validationErrors);
      }

      setDraft((prev) => {
        if (preserveDraftIfDirty && dirtyRef.current && prev) return prev;
        return structuredClone(data.settings);
      });

      if (!preserveDraftIfDirty || !dirtyRef.current) {
        setDraftPreviewContent(data.settings.generatedContent || '');
        setDraftPreviewStats(data.stats || null);
      }

      const nextInterval = REFRESH_INTERVAL_OPTIONS.includes(
        data.settings.refreshInterval as (typeof REFRESH_INTERVAL_OPTIONS)[number]
      )
        ? data.settings.refreshInterval
        : 300;
      if (!preserveDraftIfDirty) {
        setAutoRefresh(Boolean(data.settings.autoRefreshEnabled));
        setRefreshInterval(nextInterval);
      }
      setCountdown(nextInterval);
      setLastRefreshedAt(new Date().toISOString());
    },
    []
  );

  const loadOverview = useCallback(
    async (opts?: { silent?: boolean; preserveDraft?: boolean; useRefreshPost?: boolean }) => {
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;

      if (!opts?.silent) setLoading(true);
      else setRefreshing(true);
      setError(null);

      try {
        const res = await fetch(
          opts?.useRefreshPost ? '/api/admin/seo/ai-txt/refresh' : '/api/admin/seo/ai-txt',
          {
            method: opts?.useRefreshPost ? 'POST' : 'GET',
            signal: controller.signal,
            cache: 'no-store',
          }
        );

        if (res.status === 401 || res.status === 403) {
          setPermissionDenied(true);
          setError('You do not have permission to manage AI.txt settings.');
          return;
        }

        const data = await res.json().catch(() => null);
        if (!res.ok || !data?.success) {
          setError(data?.error || 'Failed to load AI.txt configuration.');
          return;
        }

        setPermissionDenied(false);
        applyOverview(data as AiTxtAdminOverviewResponse, Boolean(opts?.preserveDraft));
      } catch (err) {
        if ((err as Error)?.name === 'AbortError') return;
        setError('Unable to reach AI.txt API. Please try again.');
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [applyOverview]
  );

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadOverview();
    }, 0);
    return () => {
      window.clearTimeout(timer);
      abortRef.current?.abort();
      previewAbortRef.current?.abort();
    };
  }, [loadOverview]);

  useEffect(() => {
    if (syncKey <= 0) return;
    const timer = window.setTimeout(() => {
      void loadOverview({ silent: true, preserveDraft: false });
    }, 0);
    return () => window.clearTimeout(timer);
  }, [syncKey, loadOverview]);

  useEffect(() => {
    if (!savedSettings) return;
    onStatusChange?.({
      enabled: Boolean(savedSettings.enabled),
      migrationRequired,
    });
  }, [savedSettings, migrationRequired, onStatusChange]);

  // Auto-refresh timer (pauses on hidden tab, refreshes on visibilitychange, preserves dirty draft)
  useEffect(() => {
    if (!autoRefresh || loading || permissionDenied) return;

    const timer = window.setInterval(() => {
      if (document.hidden) return;
      setCountdown((prev) => {
        if (prev <= 1) {
          loadOverview({ silent: true, preserveDraft: true, useRefreshPost: true });
          return refreshInterval;
        }
        return prev - 1;
      });
    }, 1000);

    const handleVisibility = () => {
      if (!document.hidden) {
        loadOverview({ silent: true, preserveDraft: true, useRefreshPost: true });
      }
    };

    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [autoRefresh, refreshInterval, loading, permissionDenied, loadOverview]);

  // Debounced draft preview when form edits change
  const refreshDraftPreview = useCallback(async (currentDraft: AiTxtSettingsDto) => {
    previewAbortRef.current?.abort();
    const controller = new AbortController();
    previewAbortRef.current = controller;
    setPreviewLoading(true);

    try {
      const res = await fetch('/api/admin/seo/ai-txt/preview', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          enabled: currentDraft.enabled,
          specification: currentDraft.specification,
          policyMode: currentDraft.policyMode,
          websiteName: currentDraft.websiteName,
          websiteDescription: currentDraft.websiteDescription,
          contentOwner: currentDraft.contentOwner,
          contactEmail: currentDraft.contactEmail,
          attribution: currentDraft.attribution,
          copyrightNotice: currentDraft.copyrightNotice,
          licensingUrl: currentDraft.licensingUrl,
          privacyPolicyUrl: currentDraft.privacyPolicyUrl,
          termsUrl: currentDraft.termsUrl,
          policySettings: currentDraft.policySettings,
          contentTypeSettings: currentDraft.contentTypeSettings,
          customContent: currentDraft.customContent,
        }),
      });
      const data = await res.json().catch(() => null);
      if (res.ok && data?.success) {
        setDraftPreviewContent(data.content || '');
        if (data.stats) setDraftPreviewStats(data.stats);
        if (Array.isArray(data.conflicts)) setConflicts(data.conflicts);
        if (Array.isArray(data.unsupportedNotices)) setUnsupportedNotices(data.unsupportedNotices);
      }
    } catch (err) {
      if ((err as Error)?.name === 'AbortError') return;
    } finally {
      if (!controller.signal.aborted) setPreviewLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!draft || loading) return;
    const t = window.setTimeout(() => {
      refreshDraftPreview(draft);
    }, 450);
    return () => window.clearTimeout(t);
  }, [draft, loading, refreshDraftPreview]);

  const handleSave = async (override?: Partial<AiTxtSettingsDto>) => {
    if (!draft) return;
    const payload = { ...draft, ...(override ?? {}) };
    setSaving(true);
    setError(null);

    try {
      const res = await fetch('/api/admin/seo/ai-txt', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          enabled: payload.enabled,
          specification: payload.specification,
          policyMode: payload.policyMode,
          websiteName: payload.websiteName,
          websiteDescription: payload.websiteDescription,
          contentOwner: payload.contentOwner,
          contactEmail: payload.contactEmail,
          attribution: payload.attribution,
          copyrightNotice: payload.copyrightNotice,
          licensingUrl: payload.licensingUrl,
          privacyPolicyUrl: payload.privacyPolicyUrl,
          termsUrl: payload.termsUrl,
          policySettings: payload.policySettings,
          contentTypeSettings: payload.contentTypeSettings,
          customContent: payload.customContent,
          autoRefreshEnabled: autoRefresh,
          refreshInterval,
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.success) {
        if (data?.migrationRequired) setMigrationRequired(true);
        const msg = data?.error || 'Failed to save AI.txt configuration.';
        setError(msg);
        notify('Save Failed', msg, 'error');
        return;
      }
      applyOverview(data as AiTxtAdminOverviewResponse, false);
      notify('AI.txt Saved', 'Draft configuration saved. Click Publish or Sync to update /ai.txt.', 'success');
    } catch {
      setError('Network error while saving AI.txt configuration.');
      notify('Save Failed', 'Network error while saving AI.txt configuration.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handlePublish = async () => {
    if (publishing || permissionDenied) return;
    setPublishing(true);
    setError(null);
    try {
      const res = await fetch('/api/admin/seo/ai-txt/publish', { method: 'POST' });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.success) {
        if (data?.migrationRequired) setMigrationRequired(true);
        const msg = data?.error || 'Failed to publish AI.txt.';
        setError(msg);
        notify('Publish Failed', msg, 'error');
        return;
      }
      applyOverview(data as AiTxtAdminOverviewResponse, false);
      notify('AI.txt Published', 'Published output is now active for /ai.txt.', 'success');
    } catch {
      setError('Network error while publishing AI.txt.');
    } finally {
      setPublishing(false);
    }
  };

  const handleSync = async () => {
    if (syncing || permissionDenied) return;
    setSyncing(true);
    setError(null);
    try {
      const res = await fetch('/api/admin/seo/ai-txt/sync', { method: 'POST' });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.success) {
        if (data?.migrationRequired) setMigrationRequired(true);
        const msg = data?.error || 'Failed to sync AI.txt.';
        setError(msg);
        notify('Sync Failed', msg, 'error');
        return;
      }
      applyOverview(data as AiTxtAdminOverviewResponse, false);
      notify(
        data.changed ? 'AI.txt Synced' : 'Already Synced',
        data.changed
          ? 'Regenerated and updated the published AI.txt output.'
          : 'Published AI.txt already matches current configuration.',
        'success'
      );
    } catch {
      setError('Network error while syncing AI.txt.');
    } finally {
      setSyncing(false);
    }
  };

  const handleValidate = async () => {
    if (validating || permissionDenied) return;
    setValidating(true);
    setError(null);
    try {
      const res = await fetch('/api/admin/seo/ai-txt/validate', { method: 'POST' });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.success) {
        if (data?.migrationRequired) setMigrationRequired(true);
        const msg = data?.error || 'Failed to validate AI.txt.';
        setError(msg);
        notify('Validation Failed', msg, 'error');
        return;
      }
      if (Array.isArray(data.checks)) setValidationChecks(data.checks);
      const vStatus = String(data.validationStatus || 'warning');
      setSavedSettings((prev) =>
        prev
          ? {
              ...prev,
              validationStatus: vStatus as AiTxtSettingsDto['validationStatus'],
              lastValidatedAt: data.validatedAt || new Date().toISOString(),
              validationErrors: Array.isArray(data.checks) ? data.checks : prev.validationErrors,
            }
          : prev
      );
      notify(
        `Validation: ${vStatus.toUpperCase()}`,
        `Completed ${Array.isArray(data.checks) ? data.checks.length : 0} checks.`,
        vStatus === 'failed' ? 'error' : vStatus === 'warning' ? 'warning' : 'success'
      );
    } catch {
      setError('Network error while validating AI.txt.');
    } finally {
      setValidating(false);
    }
  };

  const handleReset = () => {
    setConfirmConfig({
      title: 'Reset AI.txt to Defaults?',
      message:
        'This resets AI.txt policy settings, specification mode, and metadata overrides to safe defaults (disabled). Custom rules and history logs are kept unless removed separately.',
      confirmText: 'Yes, Reset',
      variant: 'warning',
      onConfirm: async () => {
        setResetting(true);
        try {
          const res = await fetch('/api/admin/seo/ai-txt/reset', { method: 'POST' });
          const data = await res.json().catch(() => null);
          if (!res.ok || !data?.success) {
            setError(data?.error || 'Failed to reset AI.txt configuration.');
            notify('Reset Failed', data?.error || 'Failed to reset AI.txt configuration.', 'error');
            return;
          }
          applyOverview(data as AiTxtAdminOverviewResponse, false);
          notify('AI.txt Reset', 'Configuration restored to safe defaults.', 'success');
        } finally {
          setResetting(false);
        }
      },
    });
  };

  const handleToggleEnabled = (checked: boolean) => {
    if (!draft) return;
    if (!checked && overview?.endpoint?.isPublished && savedSettings?.enabled) {
      setConfirmConfig({
        title: 'Disable Published /ai.txt?',
        message:
          'Disabling AI.txt causes /ai.txt to return HTTP 404 until re-enabled. Your configuration and version history remain safely stored.',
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

  const updatePolicyField = <K extends keyof AiTxtPolicySettings>(
    key: K,
    value: AiTxtPolicySettings[K]
  ) => {
    setDraft((prev) =>
      prev
        ? {
            ...prev,
            policySettings: {
              ...prev.policySettings,
              [key]: value,
            },
          }
        : prev
    );
  };

  const updateCrawlerPolicy = (userAgent: string, value: AiTxtTriPolicy) => {
    setDraft((prev) =>
      prev
        ? {
            ...prev,
            policySettings: {
              ...prev.policySettings,
              crawlerPolicies: {
                ...prev.policySettings.crawlerPolicies,
                [userAgent]: value,
              },
            },
          }
        : prev
    );
  };

  const updateContentType = (key: string, patch: Partial<AiTxtContentTypeSetting>) => {
    setDraft((prev) =>
      prev
        ? {
            ...prev,
            contentTypeSettings: prev.contentTypeSettings.map((ct) =>
              ct.key === key ? { ...ct, ...patch } : ct
            ),
          }
        : prev
    );
  };

  // Custom Rules CRUD
  const resetRuleForm = () => {
    setShowRuleForm(false);
    setEditingRuleId(null);
    setRuleName('');
    setRuleType('disallow');
    setRulePath('');
    setRuleContentType('all');
    setRulePermission('disallow');
    setRuleDescription('');
    setRuleError(null);
  };

  const openEditRule = (rule: AiTxtRuleDto) => {
    setEditingRuleId(rule.id);
    setRuleName(rule.ruleName);
    setRuleType(rule.ruleType);
    setRulePath(rule.pathPattern);
    setRuleContentType(rule.contentType || 'all');
    setRulePermission(rule.permission);
    setRuleDescription(rule.description || '');
    setRuleError(null);
    setShowRuleForm(true);
  };

  const handleSubmitRule = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = ruleName.trim();
    const trimmedPath = rulePath.trim();
    if (!trimmedName) {
      setRuleError('Rule name is required.');
      return;
    }
    if (!trimmedPath.startsWith('/')) {
      setRuleError('Path pattern must start with "/".');
      return;
    }
    if (trimmedPath.includes('..')) {
      setRuleError('Path pattern cannot contain directory traversal ("..").');
      return;
    }

    setRuleBusy(true);
    setRuleError(null);
    try {
      const url = editingRuleId
        ? `/api/admin/seo/ai-txt/rules/${editingRuleId}`
        : '/api/admin/seo/ai-txt/rules';
      const method = editingRuleId ? 'PATCH' : 'POST';
      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ruleName: trimmedName,
          ruleType,
          pathPattern: trimmedPath,
          contentType: ruleContentType,
          permission: rulePermission,
          description: ruleDescription.trim() || null,
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.success) {
        setRuleError(data?.error || 'Failed to save rule.');
        return;
      }
      if (Array.isArray(data.rules)) setRules(data.rules);
      if (Array.isArray(data.conflicts)) setConflicts(data.conflicts);
      resetRuleForm();
      if (draft) refreshDraftPreview(draft);
      notify(editingRuleId ? 'Rule Updated' : 'Rule Added', 'Custom AI.txt rule saved.', 'success');
    } catch {
      setRuleError('Network error while saving rule.');
    } finally {
      setRuleBusy(false);
    }
  };

  const handleToggleRule = async (rule: AiTxtRuleDto) => {
    setRuleBusy(true);
    try {
      const res = await fetch(`/api/admin/seo/ai-txt/rules/${rule.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ isActive: !rule.isActive }),
      });
      const data = await res.json().catch(() => null);
      if (res.ok && data?.success) {
        if (Array.isArray(data.rules)) setRules(data.rules);
        if (Array.isArray(data.conflicts)) setConflicts(data.conflicts);
        if (draft) refreshDraftPreview(draft);
      }
    } finally {
      setRuleBusy(false);
    }
  };

  const handleDuplicateRule = async (rule: AiTxtRuleDto) => {
    setRuleBusy(true);
    try {
      const res = await fetch('/api/admin/seo/ai-txt/rules', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'duplicate', id: rule.id }),
      });
      const data = await res.json().catch(() => null);
      if (res.ok && data?.success && Array.isArray(data.rules)) {
        setRules(data.rules);
        if (draft) refreshDraftPreview(draft);
        notify('Rule Duplicated', `Created copy of "${rule.ruleName}".`, 'success');
      }
    } finally {
      setRuleBusy(false);
    }
  };

  const handleMoveRule = async (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= rules.length) return;
    const next = [...rules];
    const [moved] = next.splice(index, 1);
    next.splice(target, 0, moved);
    setRules(next);
    const orderedIds = next.map((r) => r.id);
    try {
      const res = await fetch('/api/admin/seo/ai-txt/rules', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'reorder', orderedIds }),
      });
      const data = await res.json().catch(() => null);
      if (res.ok && data?.success && Array.isArray(data.rules)) {
        setRules(data.rules);
        if (draft) refreshDraftPreview(draft);
      }
    } catch {
      // revert on next refresh
    }
  };

  const handleDeleteRule = (rule: AiTxtRuleDto) => {
    setConfirmConfig({
      title: 'Delete AI.txt Rule?',
      message: `Remove "${rule.ruleName}" (${rule.permission.toUpperCase()} ${rule.pathPattern})?`,
      confirmText: 'Delete Rule',
      variant: 'danger',
      onConfirm: async () => {
        const res = await fetch(`/api/admin/seo/ai-txt/rules/${rule.id}`, { method: 'DELETE' });
        const data = await res.json().catch(() => null);
        if (res.ok && data?.success && Array.isArray(data.rules)) {
          setRules(data.rules);
          if (draft) refreshDraftPreview(draft);
          notify('Rule Deleted', `"${rule.ruleName}" removed.`, 'success');
        } else {
          notify('Delete Failed', data?.error || 'Could not delete rule.', 'error');
        }
      },
    });
  };

  // Excluded Paths CRUD
  const handleAddExcludedPath = async (e: React.FormEvent) => {
    e.preventDefault();
    const path = newExcludedPath.trim();
    if (!path.startsWith('/')) {
      setExcludedError('Path must start with "/".');
      return;
    }
    if (path.includes('..')) {
      setExcludedError('Path cannot contain "..".');
      return;
    }
    setExcludedBusy(true);
    setExcludedError(null);
    try {
      const res = await fetch('/api/admin/seo/ai-txt/excluded-paths', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          pathPattern: path,
          reason: newExcludedReason.trim() || 'Excluded by administrator',
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.success) {
        setExcludedError(data?.error || 'Failed to add excluded path.');
        return;
      }
      if (Array.isArray(data.excludedPaths)) setExcludedPaths(data.excludedPaths);
      setNewExcludedPath('');
      setNewExcludedReason('');
      if (draft) refreshDraftPreview(draft);
    } finally {
      setExcludedBusy(false);
    }
  };

  const handleRemoveExcludedPath = async (item: AiTxtExcludedPathDto) => {
    if (item.id < 0) return;
    setExcludedBusy(true);
    try {
      const res = await fetch(`/api/admin/seo/ai-txt/excluded-paths?id=${item.id}`, {
        method: 'DELETE',
      });
      const data = await res.json().catch(() => null);
      if (res.ok && data?.success && Array.isArray(data.excludedPaths)) {
        setExcludedPaths(data.excludedPaths);
        if (draft) refreshDraftPreview(draft);
      }
    } finally {
      setExcludedBusy(false);
    }
  };

  // History modal
  const openHistoryModal = async () => {
    setHistoryOpen(true);
    setHistoryLoading(true);
    try {
      const res = await fetch('/api/admin/seo/ai-txt/history?limit=50', { cache: 'no-store' });
      const data = await res.json().catch(() => null);
      if (res.ok && data?.success && Array.isArray(data.logs)) {
        setHistoryLogs(data.logs);
      }
    } finally {
      setHistoryLoading(false);
    }
  };

  const handleRestoreVersion = (log: AiTxtLogDto) => {
    setConfirmConfig({
      title: `Restore Version #${log.contentVersion}?`,
      message: `Restore the published AI.txt snapshot from ${formatTimestamp(log.createdAt)}? This will update /ai.txt immediately.`,
      confirmText: 'Yes, Restore',
      variant: 'warning',
      onConfirm: async () => {
        const res = await fetch('/api/admin/seo/ai-txt/history', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ logId: log.id }),
        });
        const data = await res.json().catch(() => null);
        if (!res.ok || !data?.success) {
          notify('Restore Failed', data?.error || 'Could not restore snapshot.', 'error');
          return;
        }
        applyOverview(data as AiTxtAdminOverviewResponse, false);
        setHistoryOpen(false);
        notify('Version Restored', `Restored snapshot v${log.contentVersion}.`, 'success');
      },
    });
  };

  const handleCopyUrl = async () => {
    const url = overview?.endpoint?.publicUrl;
    if (!url) return;
    try {
      await navigator.clipboard.writeText(url);
      setCopiedUrl(true);
      notify('Copied', 'AI.txt URL copied to clipboard.', 'success');
      window.setTimeout(() => setCopiedUrl(false), 1800);
    } catch {
      notify('Copy Failed', 'Could not access clipboard.', 'warning');
    }
  };

  const activeOutputText =
    outputTab === 'published'
      ? savedSettings?.publishedContent || '# No published /ai.txt snapshot yet.'
      : draftPreviewContent || savedSettings?.generatedContent || '';

  const activeOutputLines = useMemo(
    () => activeOutputText.replace(/\n$/, '').split('\n'),
    [activeOutputText]
  );

  const handleCopyContent = async () => {
    try {
      await navigator.clipboard.writeText(activeOutputText);
      setCopiedContent(true);
      notify('Copied', 'AI.txt content copied to clipboard.', 'success');
      window.setTimeout(() => setCopiedContent(false), 1800);
    } catch {
      notify('Copy Failed', 'Could not access clipboard.', 'warning');
    }
  };

  const handleDownload = () => {
    const blob = new Blob([activeOutputText], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'ai.txt';
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const detectedCountMap = useMemo(() => {
    const map: Record<string, number> = {};
    for (const m of overview?.detectedModules || []) {
      map[m.key] = m.publishedCount;
    }
    return map;
  }, [overview?.detectedModules]);

  const activeSpec =
    draft && overview?.specifications?.[draft.specification]
      ? overview.specifications[draft.specification]
      : null;

  if (loading && !draft) {
    return (
      <section
        aria-label="AI.txt Configuration"
        className="p-6 rounded-3xl bg-slate-50/80 border border-slate-200 flex flex-col gap-4 shadow-2xs"
      >
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-indigo-500/10 text-indigo-700 flex items-center justify-center">
            <Shield className="w-4 h-4" />
          </div>
          <div className="h-4 w-48 rounded bg-slate-200 animate-pulse" />
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-16 rounded-xl bg-white border border-slate-200 animate-pulse" />
          ))}
        </div>
        <div className="h-40 rounded-xl bg-white border border-slate-200 animate-pulse" />
      </section>
    );
  }

  return (
    <section
      aria-labelledby="ai-txt-heading"
      className="p-6 rounded-3xl bg-slate-50/80 border border-slate-200 flex flex-col gap-5 shadow-2xs"
    >
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4 border-b border-slate-200/80 pb-4">
        <div className="flex items-start gap-3 min-w-0">
          <div className="w-9 h-9 shrink-0 rounded-xl bg-indigo-500/10 text-indigo-700 flex items-center justify-center border border-indigo-200/70">
            <Shield className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5">
              <h3 id="ai-txt-heading" className="text-sm font-bold text-slate-900 m-0 mr-1">
                AI.txt Configuration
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
              {savedSettings?.validationStatus === 'pass' && (
                <span className="text-[10px] font-extrabold uppercase px-2.5 py-0.5 rounded-full border bg-emerald-50 text-emerald-800 border-emerald-200">
                  Valid
                </span>
              )}
              {savedSettings?.validationStatus === 'warning' && (
                <span className="text-[10px] font-extrabold uppercase px-2.5 py-0.5 rounded-full border bg-amber-50 text-amber-800 border-amber-200">
                  Warning
                </span>
              )}
              {savedSettings?.validationStatus === 'failed' && (
                <span className="text-[10px] font-extrabold uppercase px-2.5 py-0.5 rounded-full border bg-red-50 text-red-800 border-red-200">
                  Invalid
                </span>
              )}
              {isDirty ? (
                <span className="text-[10px] font-extrabold uppercase px-2.5 py-0.5 rounded-full border bg-amber-50 text-amber-800 border-amber-200">
                  Pending Changes
                </span>
              ) : overview?.endpoint?.hasUnpublishedChanges ? (
                <span className="text-[10px] font-extrabold uppercase px-2.5 py-0.5 rounded-full border bg-amber-50 text-amber-800 border-amber-200">
                  Out of Sync
                </span>
              ) : (
                <span className="text-[10px] font-extrabold uppercase px-2.5 py-0.5 rounded-full border bg-slate-100 text-slate-700 border-slate-200">
                  Synced
                </span>
              )}
              {overview?.endpoint?.siteEnvironment === 'staging' && (
                <span className="text-[10px] font-extrabold uppercase px-2.5 py-0.5 rounded-full border bg-amber-50 text-amber-800 border-amber-200">
                  Noindex Environment
                </span>
              )}
              {previewLoading && (
                <span className="text-[10px] font-extrabold uppercase px-2.5 py-0.5 rounded-full border bg-blue-50 text-blue-800 border-blue-200">
                  Generating
                </span>
              )}
            </div>
            <p className="text-[11px] text-slate-600 m-0 mt-1">
              Manage AI content usage preferences and publish machine-readable policies at{' '}
              <code className="font-mono text-slate-800">/ai.txt</code>.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <div className="flex items-center gap-1 bg-white border border-slate-200 rounded-xl px-2 py-1">
            <button
              type="button"
              onClick={() => setAutoRefresh((v) => !v)}
              className={`text-[11px] font-bold cursor-pointer ${
                autoRefresh ? 'text-emerald-800' : 'text-slate-500'
              }`}
              title="Toggle automatic status refresh"
            >
              Auto: {autoRefresh ? `${countdown}s` : 'Off'}
            </button>
            <select
              aria-label="Auto-refresh interval"
              value={refreshInterval}
              onChange={(e) => {
                const val = Number(e.target.value);
                setRefreshInterval(val);
                setCountdown(val);
              }}
              className="text-[10px] font-mono text-slate-600 bg-transparent outline-none cursor-pointer"
            >
              {REFRESH_INTERVAL_OPTIONS.map((sec) => (
                <option key={sec} value={sec}>
                  {sec}s
                </option>
              ))}
            </select>
          </div>

          <button
            type="button"
            disabled={refreshing || permissionDenied}
            onClick={() => loadOverview({ silent: true, preserveDraft: true, useRefreshPost: true })}
            className="px-3 py-1.5 rounded-xl bg-white border border-emerald-300 text-emerald-800 text-xs font-bold hover:bg-emerald-50 flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            Refresh
          </button>

          <button
            type="button"
            disabled={validating || permissionDenied || migrationRequired}
            onClick={handleValidate}
            className="px-3 py-1.5 rounded-xl bg-white border border-slate-300 text-slate-700 text-xs font-bold hover:bg-slate-100 flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <ShieldCheck className="w-3.5 h-3.5" />
            {validating ? 'Validating...' : 'Validate'}
          </button>

          <button
            type="button"
            disabled={syncing || permissionDenied || migrationRequired}
            onClick={handleSync}
            className="px-3 py-1.5 rounded-xl bg-white border border-slate-300 text-slate-700 text-xs font-bold hover:bg-slate-100 flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
            {syncing ? 'Syncing...' : 'Sync'}
          </button>

          <button
            type="button"
            disabled={permissionDenied}
            onClick={openHistoryModal}
            className="px-3 py-1.5 rounded-xl bg-white border border-slate-300 text-slate-700 text-xs font-bold hover:bg-slate-100 flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <History className="w-3.5 h-3.5" />
            History
          </button>

          <button
            type="button"
            disabled={resetting || permissionDenied || migrationRequired}
            onClick={handleReset}
            className="px-2.5 py-1.5 rounded-xl bg-white border border-slate-300 text-slate-600 text-xs font-bold hover:bg-slate-100 flex items-center gap-1 cursor-pointer disabled:opacity-50"
            title="Reset AI.txt configuration to defaults"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Reset
          </button>

          <div className="pl-1 flex items-center">
            <Switch
              id="ai-txt-enabled-toggle"
              checked={Boolean(draft?.enabled)}
              disabled={saving || permissionDenied}
              onChange={handleToggleEnabled}
            />
          </div>
        </div>
      </div>

      {/* Migration Banner */}
      {migrationRequired && (
        <div
          role="alert"
          className="p-4 rounded-2xl bg-amber-50 border border-amber-200 text-amber-900 text-xs flex items-start gap-2.5"
        >
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-700" />
          <div>
            <span className="font-extrabold block mb-0.5">Database Migration Required</span>
            AI.txt tables have not been installed yet. Run{' '}
            <code className="font-mono bg-amber-100 px-1.5 py-0.5 rounded">
              drizzle/ai_txt_upgrade.sql
            </code>{' '}
            in MySQL / phpMyAdmin to enable saving, custom rules, publishing, and version history.
          </div>
        </div>
      )}

      {/* Error Banner */}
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
          <label htmlFor="ai-txt-endpoint" className="text-xs font-bold text-slate-700">
            Canonical AI.txt Endpoint
          </label>
          <span className="text-[10px] font-extrabold text-slate-500 uppercase tracking-wide">
            Type: {overview?.endpoint?.contentType || 'text/plain; charset=utf-8'}
          </span>
        </div>
        <div className="flex items-center gap-2">
          <input
            id="ai-txt-endpoint"
            type="text"
            readOnly
            value={overview?.endpoint?.publicUrl || '/ai.txt'}
            className="flex-1 min-w-0 bg-white border border-slate-300 rounded-xl px-3.5 py-2.5 text-xs font-mono font-semibold text-slate-800 select-all outline-none"
          />
          <button
            type="button"
            onClick={handleCopyUrl}
            className="px-3 py-2.5 bg-white border border-slate-300 hover:bg-slate-100 rounded-xl text-slate-700 text-xs font-bold flex items-center gap-1.5 cursor-pointer shrink-0"
          >
            {copiedUrl ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
            {copiedUrl ? 'Copied' : 'Copy'}
          </button>
          <a
            href="/ai.txt"
            target="_blank"
            rel="noopener noreferrer"
            aria-label="Open /ai.txt in a new tab"
            className="p-2.5 bg-primary hover:bg-slate-800 text-white rounded-xl flex items-center justify-center shrink-0"
            title="View /ai.txt"
          >
            <ExternalLink className="w-4 h-4" />
          </a>
        </div>
        <div className="mt-1.5 flex flex-wrap items-center gap-3 text-[11px] text-slate-500">
          <span>
            Status:{' '}
            <strong className={overview?.endpoint?.servesStatus === 200 ? 'text-emerald-700' : 'text-slate-700'}>
              HTTP {overview?.endpoint?.servesStatus ?? 404}
            </strong>
          </span>
          <span>
            Published: <strong>{overview?.endpoint?.isPublished ? 'Yes' : 'No'}</strong>
          </span>
          <span>Last checked: {formatTimestamp(lastRefreshedAt)}</span>
        </div>
      </div>

      {/* Compact Stats Grid */}
      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2.5">
        {[
          { label: 'Active Rules', value: String(stats?.activeRulesCount ?? 0) },
          { label: 'Allow Rules', value: String(stats?.allowRulesCount ?? 0) },
          { label: 'Disallow Rules', value: String(stats?.disallowRulesCount ?? 0) },
          { label: 'File Size', value: formatBytes(draftPreviewStats?.utf8Bytes ?? stats?.utf8Bytes ?? 0) },
          { label: 'Last Generated', value: formatTimestamp(savedSettings?.lastGeneratedAt), compact: true },
          { label: 'Last Synced', value: formatTimestamp(savedSettings?.lastSyncedAt), compact: true },
          { label: 'Last Validated', value: formatTimestamp(savedSettings?.lastValidatedAt), compact: true },
          { label: 'HTTP Status', value: String(overview?.endpoint?.servesStatus ?? 404) },
        ].map((item) => (
          <div key={item.label} className="p-3 bg-white rounded-xl border border-slate-200/80 min-w-0">
            <span className="text-[10px] font-bold text-slate-500 uppercase block mb-0.5 truncate">
              {item.label}
            </span>
            <span
              className={`${
                item.compact ? 'text-[11px] font-semibold text-slate-700' : 'text-sm font-extrabold text-slate-900 font-mono'
              } block truncate`}
              title={item.value}
            >
              {item.value}
            </span>
          </div>
        ))}
      </div>

      {/* Specification Selector & Notice */}
      {draft && (
        <div className="p-4 rounded-2xl bg-white border border-slate-200 flex flex-col gap-3">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div>
              <label htmlFor="ai-txt-spec" className="block text-xs font-bold text-slate-700 mb-1">
                Specification Format
              </label>
              <select
                id="ai-txt-spec"
                disabled={permissionDenied}
                value={draft.specification}
                onChange={(e) =>
                  setDraft({ ...draft, specification: e.target.value as AiTxtSpecificationId })
                }
                className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-slate-50 text-xs font-semibold text-slate-800 outline-none focus:border-primary"
              >
                <option value="spawning-ai-txt">Spawning AI.txt (Community Draft)</option>
                <option value="ietf-ai-txt-draft">IETF-Style AI.txt Draft (Key-Value)</option>
              </select>
            </div>
            <div>
              <label htmlFor="ai-txt-mode" className="block text-xs font-bold text-slate-700 mb-1">
                Policy Mode
              </label>
              <select
                id="ai-txt-mode"
                disabled={permissionDenied}
                value={draft.policyMode}
                onChange={(e) =>
                  setDraft({ ...draft, policyMode: e.target.value as AiTxtPolicyMode })
                }
                className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-slate-50 text-xs font-semibold text-slate-800 outline-none focus:border-primary"
              >
                <option value="spawning">Standard Specification Mode</option>
                <option value="custom">Custom Policy Mode (Extended Comments &amp; Notes)</option>
              </select>
            </div>
          </div>

          <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-[11px] text-slate-600 flex items-start gap-2">
            <Info className="w-4 h-4 shrink-0 mt-0.5 text-slate-500" />
            <div className="space-y-1">
              <p className="m-0">
                <strong className="text-slate-800">{activeSpec?.status || 'Informal draft specification'}.</strong>{' '}
                Adoption and compliance vary between AI providers; publishing <code className="font-mono">/ai.txt</code> does not guarantee crawler enforcement or SEO ranking changes.
              </p>
              {unsupportedNotices.length > 0 && (
                <p className="m-0 text-amber-800">
                  <strong>Informational-only fields in current mode:</strong>{' '}
                  {unsupportedNotices.map((n) => n.label).join(', ')}.
                </p>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Policy Configuration Editor */}
      {draft && (
        <div className="p-4 rounded-2xl bg-white border border-slate-200 flex flex-col gap-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-800">Policy Preferences</span>
            <span className="text-[10px] font-bold text-slate-500 uppercase">Allow / Disallow / Unspecified</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {(
              [
                ['aiTraining', 'AI Training'],
                ['aiIndexing', 'AI Search & Indexing'],
                ['aiSummarization', 'AI Summarization'],
                ['aiSearch', 'AI Search Discovery'],
                ['ragUsage', 'RAG / Grounding Usage'],
                ['commercialUsage', 'Commercial AI Usage'],
              ] as const
            ).map(([key, label]) => (
              <div key={key} className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-slate-50 border border-slate-200">
                <label htmlFor={`policy-${key}`} className="text-xs font-semibold text-slate-700">
                  {label}
                </label>
                <select
                  id={`policy-${key}`}
                  disabled={permissionDenied}
                  value={draft.policySettings[key]}
                  onChange={(e) => updatePolicyField(key, e.target.value as AiTxtTriPolicy)}
                  className="px-2 py-1 rounded-lg border border-slate-300 bg-white text-[11px] font-bold text-slate-800 outline-none focus:border-primary"
                >
                  <option value="allow">Allow</option>
                  <option value="disallow">Disallow</option>
                  <option value="unspecified">Unspecified</option>
                </select>
              </div>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-4 pt-1 text-xs">
            <label className="flex items-center gap-2 font-semibold text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={draft.policySettings.attributionRequired}
                onChange={(e) => updatePolicyField('attributionRequired', e.target.checked)}
                className="accent-primary"
              />
              Attribution Required
            </label>
            <label className="flex items-center gap-2 font-semibold text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={draft.policySettings.includeMetadataComments}
                onChange={(e) => updatePolicyField('includeMetadataComments', e.target.checked)}
                className="accent-primary"
              />
              Include Metadata Comments
            </label>
            <label className="flex items-center gap-2 font-semibold text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={draft.policySettings.includeExcludedPaths}
                onChange={(e) => updatePolicyField('includeExcludedPaths', e.target.checked)}
                className="accent-primary"
              />
              Emit Excluded Paths as Disallow
            </label>
            <label className="flex items-center gap-2 font-semibold text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={draft.policySettings.includeCustomContent}
                onChange={(e) => updatePolicyField('includeCustomContent', e.target.checked)}
                className="accent-primary"
              />
              Append Custom Policy Notes
            </label>
          </div>
        </div>
      )}

      {/* Optional Public Metadata Overrides */}
      {draft && (
        <div className="p-4 rounded-2xl bg-white border border-slate-200 flex flex-col gap-3">
          <span className="text-xs font-bold text-slate-800">Public Metadata Overrides (Optional)</span>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {(
              [
                ['websiteName', 'Website Name', 'text'],
                ['contentOwner', 'Content Owner', 'text'],
                ['contactEmail', 'Contact Email', 'email'],
                ['attribution', 'Attribution Requirement', 'text'],
                ['copyrightNotice', 'Copyright Notice', 'text'],
                ['licensingUrl', 'Licensing URL', 'url'],
                ['privacyPolicyUrl', 'Privacy Policy URL', 'url'],
                ['termsUrl', 'Terms URL', 'url'],
              ] as const
            ).map(([field, label, type]) => (
              <div key={field}>
                <label htmlFor={`meta-${field}`} className="block text-[11px] font-bold text-slate-600 mb-1">
                  {label}
                </label>
                <input
                  id={`meta-${field}`}
                  type={type}
                  disabled={permissionDenied}
                  value={draft[field]}
                  onChange={(e) => setDraft({ ...draft, [field]: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs text-slate-800 outline-none focus:border-primary"
                />
              </div>
            ))}
            <div className="md:col-span-2 lg:col-span-3">
              <label htmlFor="meta-websiteDescription" className="block text-[11px] font-bold text-slate-600 mb-1">
                Website Description
              </label>
              <input
                id="meta-websiteDescription"
                type="text"
                disabled={permissionDenied}
                value={draft.websiteDescription}
                onChange={(e) => setDraft({ ...draft, websiteDescription: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs text-slate-800 outline-none focus:border-primary"
              />
            </div>
            <div className="md:col-span-2 lg:col-span-3">
              <label htmlFor="meta-customContent" className="block text-[11px] font-bold text-slate-600 mb-1">
                Additional Custom Policy Notes
              </label>
              <textarea
                id="meta-customContent"
                rows={2}
                disabled={permissionDenied}
                value={draft.customContent}
                onChange={(e) => setDraft({ ...draft, customContent: e.target.value })}
                placeholder="Optional comment lines included when 'Append Custom Policy Notes' is enabled..."
                className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-mono text-slate-800 outline-none focus:border-primary resize-y"
              />
            </div>
          </div>
        </div>
      )}

      {/* Content Type Configuration */}
      {draft && (
        <div className="p-4 rounded-2xl bg-white border border-slate-200 flex flex-col gap-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-800">Content Type Rules</span>
            <span className="text-[10px] font-bold text-slate-500 uppercase">Detected Public Modules</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
            {draft.contentTypeSettings.map((ct) => {
              const count = detectedCountMap[ct.key] ?? 0;
              return (
                <div
                  key={ct.key}
                  className={`p-3 rounded-xl border flex flex-col gap-2 ${
                    ct.enabled ? 'bg-slate-50 border-slate-200' : 'bg-slate-50/40 border-slate-100 opacity-75'
                  }`}
                >
                  <label className="flex items-center justify-between gap-2 cursor-pointer">
                    <span className="flex items-center gap-2 min-w-0">
                      <input
                        type="checkbox"
                        checked={ct.enabled}
                        onChange={(e) => updateContentType(ct.key, { enabled: e.target.checked })}
                        className="accent-primary"
                      />
                      <span className="text-xs font-bold text-slate-800 truncate">{ct.label}</span>
                    </span>
                    <span className="text-[10px] font-mono text-slate-500 shrink-0">{count}</span>
                  </label>
                  <div className="flex items-center justify-between gap-2">
                    <code className="text-[10px] font-mono text-slate-500 truncate">{ct.basePath}</code>
                    <select
                      aria-label={`${ct.label} permission`}
                      disabled={!ct.enabled || permissionDenied}
                      value={ct.permission}
                      onChange={(e) =>
                        updateContentType(ct.key, { permission: e.target.value as AiTxtPermission })
                      }
                      className="px-2 py-0.5 rounded-lg border border-slate-300 bg-white text-[10px] font-bold text-slate-800"
                    >
                      <option value="allow">Allow</option>
                      <option value="disallow">Disallow</option>
                    </select>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Custom AI.txt Rules CRUD */}
      <div className="p-4 rounded-2xl bg-white border border-slate-200 flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <span className="text-xs font-bold text-slate-800 block">Custom AI.txt Rules</span>
            <span className="text-[11px] text-slate-500">
              Path-level Allow / Disallow rules ordered by priority.
            </span>
          </div>
          <button
            type="button"
            disabled={permissionDenied || migrationRequired}
            onClick={() => {
              resetRuleForm();
              setShowRuleForm(true);
            }}
            className="px-3 py-1.5 rounded-xl bg-primary hover:bg-slate-800 text-white text-xs font-bold flex items-center gap-1 cursor-pointer disabled:opacity-50"
          >
            <Plus className="w-3.5 h-3.5" />
            Add Rule
          </button>
        </div>

        {conflicts.length > 0 && (
          <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-[11px] space-y-1">
            {conflicts.map((c, i) => (
              <div key={i} className="flex items-start gap-1.5">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5 text-amber-700" />
                <span>
                  <strong className="uppercase">{c.severity}:</strong> {c.message}
                </span>
              </div>
            ))}
          </div>
        )}

        {showRuleForm && (
          <form
            onSubmit={handleSubmitRule}
            className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 flex flex-col gap-3"
          >
            <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
              <div>
                <label htmlFor="rule-name" className="block text-[11px] font-bold text-slate-700 mb-1">
                  Rule Name
                </label>
                <input
                  id="rule-name"
                  type="text"
                  value={ruleName}
                  onChange={(e) => setRuleName(e.target.value)}
                  placeholder="e.g. Disallow private guides"
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs outline-none focus:border-primary"
                />
              </div>
              <div>
                <label htmlFor="rule-path" className="block text-[11px] font-bold text-slate-700 mb-1">
                  Path Pattern
                </label>
                <input
                  id="rule-path"
                  type="text"
                  value={rulePath}
                  onChange={(e) => setRulePath(e.target.value)}
                  placeholder="/private/"
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-mono outline-none focus:border-primary"
                />
              </div>
              <div>
                <label htmlFor="rule-permission" className="block text-[11px] font-bold text-slate-700 mb-1">
                  Permission
                </label>
                <select
                  id="rule-permission"
                  value={rulePermission}
                  onChange={(e) => setRulePermission(e.target.value as AiTxtPermission)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-semibold outline-none focus:border-primary"
                >
                  <option value="allow">Allow</option>
                  <option value="disallow">Disallow</option>
                </select>
              </div>
              <div>
                <label htmlFor="rule-type" className="block text-[11px] font-bold text-slate-700 mb-1">
                  Rule Type
                </label>
                <select
                  id="rule-type"
                  value={ruleType}
                  onChange={(e) => setRuleType(e.target.value as AiTxtRuleType)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs outline-none focus:border-primary"
                >
                  <option value="allow">Allow</option>
                  <option value="disallow">Disallow</option>
                  <option value="crawler">Crawler</option>
                  <option value="content_type">Content Type</option>
                  <option value="custom">Custom</option>
                </select>
              </div>
              <div className="md:col-span-2">
                <label htmlFor="rule-desc" className="block text-[11px] font-bold text-slate-700 mb-1">
                  Description (Optional)
                </label>
                <input
                  id="rule-desc"
                  type="text"
                  value={ruleDescription}
                  onChange={(e) => setRuleDescription(e.target.value)}
                  placeholder="Internal note explaining this rule"
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs outline-none focus:border-primary"
                />
              </div>
            </div>
            {ruleError && (
              <p role="alert" className="m-0 text-[11px] font-semibold text-red-700">
                {ruleError}
              </p>
            )}
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={resetRuleForm}
                className="px-3 py-1.5 rounded-xl bg-white border border-slate-300 text-xs font-bold text-slate-700 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={ruleBusy}
                className="px-3 py-1.5 rounded-xl bg-primary text-white text-xs font-bold cursor-pointer disabled:opacity-50"
              >
                {ruleBusy ? 'Saving...' : editingRuleId ? 'Update Rule' : 'Create Rule'}
              </button>
            </div>
          </form>
        )}

        {rules.length === 0 ? (
          <div className="p-4 rounded-xl bg-slate-50 border border-dashed border-slate-200 text-center text-xs text-slate-500">
            No custom rules configured yet. Policy preferences and content type rules still apply.
          </div>
        ) : (
          <div className="overflow-x-auto border border-slate-200 rounded-xl">
            <table className="w-full text-left border-collapse text-xs">
              <thead className="bg-slate-50 text-[10px] font-extrabold uppercase text-slate-500">
                <tr>
                  <th className="py-2 px-3">Order</th>
                  <th className="py-2 px-3">Rule</th>
                  <th className="py-2 px-3">Path</th>
                  <th className="py-2 px-3">Permission</th>
                  <th className="py-2 px-3">Active</th>
                  <th className="py-2 px-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rules.map((rule, idx) => (
                  <tr key={rule.id} className={rule.isActive ? 'bg-white' : 'bg-slate-50/70 opacity-70'}>
                    <td className="py-2 px-3 whitespace-nowrap">
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          disabled={idx === 0 || ruleBusy}
                          onClick={() => handleMoveRule(idx, -1)}
                          aria-label="Move rule up"
                          className="p-1 rounded hover:bg-slate-100 disabled:opacity-30 cursor-pointer"
                        >
                          <ArrowUp className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === rules.length - 1 || ruleBusy}
                          onClick={() => handleMoveRule(idx, 1)}
                          aria-label="Move rule down"
                          className="p-1 rounded hover:bg-slate-100 disabled:opacity-30 cursor-pointer"
                        >
                          <ArrowDown className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                    <td className="py-2 px-3">
                      <span className="font-bold text-slate-800 block">{rule.ruleName}</span>
                      {rule.description && (
                        <span className="text-[10px] text-slate-500">{rule.description}</span>
                      )}
                    </td>
                    <td className="py-2 px-3 font-mono text-[11px] text-slate-700">{rule.pathPattern}</td>
                    <td className="py-2 px-3">
                      <span
                        className={`text-[10px] font-extrabold uppercase px-2 py-0.5 rounded-full border ${
                          rule.permission === 'allow'
                            ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                            : 'bg-red-50 text-red-800 border-red-200'
                        }`}
                      >
                        {rule.permission}
                      </span>
                    </td>
                    <td className="py-2 px-3">
                      <input
                        type="checkbox"
                        checked={rule.isActive}
                        disabled={ruleBusy}
                        onChange={() => handleToggleRule(rule)}
                        aria-label={`Toggle ${rule.ruleName}`}
                        className="accent-primary cursor-pointer"
                      />
                    </td>
                    <td className="py-2 px-3 whitespace-nowrap text-right">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => openEditRule(rule)}
                          aria-label="Edit rule"
                          className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-600 cursor-pointer"
                        >
                          <Edit2 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDuplicateRule(rule)}
                          aria-label="Duplicate rule"
                          className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-600 cursor-pointer"
                        >
                          <Copy className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteRule(rule)}
                          aria-label="Delete rule"
                          className="p-1.5 rounded-lg hover:bg-red-50 text-red-600 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Exclude Paths from AI.txt */}
      <div className="p-4 rounded-2xl bg-white border border-slate-200 flex flex-col gap-3">
        <div>
          <span className="text-xs font-bold text-slate-800 block">Excluded Paths</span>
          <span className="text-[11px] text-slate-500">
            System and custom paths excluded from AI.txt processing. Note: excluding a path from generator lists is distinct from publishing an explicit <code className="font-mono">Disallow</code> directive (controlled above).
          </span>
        </div>

        <form onSubmit={handleAddExcludedPath} className="flex flex-col sm:flex-row gap-2">
          <input
            type="text"
            value={newExcludedPath}
            onChange={(e) => setNewExcludedPath(e.target.value)}
            placeholder="/private-section/"
            disabled={permissionDenied || migrationRequired}
            className="flex-1 px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-mono outline-none focus:border-primary"
          />
          <input
            type="text"
            value={newExcludedReason}
            onChange={(e) => setNewExcludedReason(e.target.value)}
            placeholder="Reason (optional)"
            disabled={permissionDenied || migrationRequired}
            className="flex-1 px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs outline-none focus:border-primary"
          />
          <button
            type="submit"
            disabled={excludedBusy || permissionDenied || migrationRequired}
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
          {excludedPaths.map((p) => (
            <span
              key={p.id}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[11px] font-mono ${
                p.isSystem
                  ? 'bg-slate-100 border-slate-200 text-slate-700'
                  : 'bg-white border-slate-300 text-slate-800'
              }`}
              title={p.reason || undefined}
            >
              <span>{p.pathPattern}</span>
              <span className="text-[9px] font-sans font-extrabold uppercase text-slate-500">
                {p.isSystem ? 'System' : 'Custom'}
              </span>
              {!p.isSystem && p.id > 0 && (
                <button
                  type="button"
                  disabled={excludedBusy}
                  onClick={() => handleRemoveExcludedPath(p)}
                  aria-label={`Remove ${p.pathPattern}`}
                  className="text-slate-400 hover:text-red-600 cursor-pointer"
                >
                  <X className="w-3 h-3" />
                </button>
              )}
            </span>
          ))}
        </div>
      </div>

      {/* Recognized AI Crawlers Informational Panel */}
      {overview?.crawlers && (
        <div className="p-4 rounded-2xl bg-white border border-slate-200 flex flex-col gap-3">
          <div>
            <span className="text-xs font-bold text-slate-800 block">
              Recognized AI Crawlers &amp; robots.txt Comparison
            </span>
            <span className="text-[11px] text-slate-500">
              Read-only comparison against your live <code className="font-mono">/robots.txt</code>. These crawlers honor <code className="font-mono">robots.txt</code> (RFC 9309), not <code className="font-mono">ai.txt</code>. Changing settings here never overwrites <code className="font-mono">robots.txt</code>.
            </span>
          </div>
          <div className="overflow-x-auto border border-slate-200 rounded-xl">
            <table className="w-full text-left border-collapse text-xs">
              <thead className="bg-slate-50 text-[10px] font-extrabold uppercase text-slate-500">
                <tr>
                  <th className="py-2 px-3">Crawler</th>
                  <th className="py-2 px-3">Operator / Role</th>
                  <th className="py-2 px-3">AI.txt Preference</th>
                  <th className="py-2 px-3">robots.txt Status</th>
                  <th className="py-2 px-3">Alignment</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {overview.crawlers.map((crawler) => {
                  const comp = overview.robotsComparison?.find(
                    (c) => c.userAgent === crawler.userAgent
                  );
                  const currentPref =
                    draft?.policySettings.crawlerPolicies?.[crawler.userAgent] ?? 'unspecified';
                  return (
                    <tr key={crawler.userAgent} className="bg-white">
                      <td className="py-2 px-3">
                        <code className="font-mono font-bold text-slate-900">{crawler.userAgent}</code>
                        <span className="block text-[10px] text-slate-500">
                          Honors ai.txt: {crawler.honorsAiTxt}
                        </span>
                      </td>
                      <td className="py-2 px-3">
                        <span className="font-semibold text-slate-700">{crawler.operator}</span>
                        <span className="block text-[10px] text-slate-500">{crawler.officialRole}</span>
                      </td>
                      <td className="py-2 px-3">
                        <select
                          aria-label={`${crawler.userAgent} AI.txt preference`}
                          disabled={permissionDenied}
                          value={currentPref}
                          onChange={(e) =>
                            updateCrawlerPolicy(crawler.userAgent, e.target.value as AiTxtTriPolicy)
                          }
                          className="px-2 py-1 rounded-lg border border-slate-300 bg-white text-[11px] font-bold text-slate-800"
                        >
                          <option value="allow">Allow</option>
                          <option value="disallow">Disallow</option>
                          <option value="unspecified">Unspecified</option>
                        </select>
                      </td>
                      <td className="py-2 px-3 font-mono text-[11px] text-slate-700">
                        {comp?.robotsTxtStatus || 'unknown'}
                      </td>
                      <td className="py-2 px-3">
                        {comp ? (
                          <span
                            className={`text-[10px] font-extrabold uppercase px-2 py-0.5 rounded-full border ${
                              comp.matches
                                ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                                : 'bg-amber-50 text-amber-800 border-amber-200'
                            }`}
                            title={comp.note}
                          >
                            {comp.matches ? 'Aligned' : 'Differs'}
                          </span>
                        ) : (
                          <span className="text-[10px] text-slate-400">N/A</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Validation Results Panel */}
      {validationChecks.length > 0 && (
        <div className="p-4 rounded-2xl bg-white border border-slate-200 flex flex-col gap-2.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-800">Validation Results</span>
            <span className="text-[10px] font-mono text-slate-500">
              {validationChecks.length} checks
            </span>
          </div>
          <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden">
            {validationChecks.map((check) => (
              <div key={check.id} className="p-3 bg-white flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className="min-w-0">
                  <span className="text-xs font-bold text-slate-800 block">{check.label}</span>
                  <span className="text-[11px] text-slate-600 block">{check.message}</span>
                </div>
                <span
                  className={`text-[10px] font-extrabold uppercase px-2.5 py-0.5 rounded-full border shrink-0 self-start sm:self-center ${statusPillClasses(
                    check.status
                  )}`}
                >
                  {check.status.replace('_', ' ')}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Effective AI.txt Output */}
      <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
        <div className="px-4 py-2.5 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2 bg-slate-50/60">
          <div className="flex flex-wrap items-center gap-3">
            <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-600">
              Effective AI.txt Output
            </span>
            <div role="tablist" aria-label="AI.txt output view" className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5">
              <button
                type="button"
                role="tab"
                aria-selected={outputTab === 'draft'}
                onClick={() => setOutputTab('draft')}
                className={`px-2.5 py-1 rounded-md text-[11px] font-bold cursor-pointer ${
                  outputTab === 'draft' ? 'bg-primary text-white' : 'text-slate-600 hover:bg-slate-50'
                }`}
              >
                Draft Preview
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={outputTab === 'published'}
                onClick={() => setOutputTab('published')}
                className={`px-2.5 py-1 rounded-md text-[11px] font-bold cursor-pointer ${
                  outputTab === 'published' ? 'bg-primary text-white' : 'text-slate-600 hover:bg-slate-50'
                }`}
              >
                Published Output
              </button>
            </div>
            <span className="text-[10px] font-mono text-slate-500">
              {activeOutputLines.length} lines · {formatBytes(new TextEncoder().encode(activeOutputText).length)}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {draft && (
              <button
                type="button"
                onClick={() => refreshDraftPreview(draft)}
                className="px-2.5 py-1 rounded-lg bg-white border border-slate-200 hover:bg-slate-100 text-[11px] font-bold text-slate-700 flex items-center gap-1 cursor-pointer"
              >
                <RefreshCw className={`w-3 h-3 ${previewLoading ? 'animate-spin' : ''}`} />
                Preview
              </button>
            )}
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
              expandedOutput ? 'max-h-[38rem]' : 'max-h-72'
            }`}
          >
            {activeOutputLines.map((line, idx) => (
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

      {/* Footer Save / Publish Actions */}
      <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
        <div className="text-[11px] text-slate-600 flex items-center gap-1.5">
          {isDirty ? (
            <>
              <AlertCircle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
              <span className="font-semibold text-amber-800">
                Unsaved draft changes. Save first, then Publish to update /ai.txt.
              </span>
            </>
          ) : (
            <>
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
              <span>All AI.txt draft settings are saved (v{savedSettings?.configurationVersion ?? 1}).</span>
            </>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={saving || permissionDenied || migrationRequired || !isDirty}
            onClick={() => handleSave()}
            className="px-4 py-2 rounded-xl bg-white border border-slate-300 hover:bg-slate-100 text-slate-800 text-xs font-extrabold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <Save className="w-3.5 h-3.5" />
            {saving ? 'Saving...' : 'Save Changes'}
          </button>
          <button
            type="button"
            disabled={publishing || saving || permissionDenied || migrationRequired}
            onClick={handlePublish}
            className="px-4 py-2 rounded-xl bg-primary hover:bg-slate-800 text-white text-xs font-extrabold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <Upload className="w-3.5 h-3.5" />
            {publishing ? 'Publishing...' : 'Publish /ai.txt'}
          </button>
        </div>
      </div>

      {/* Version History Modal */}
      {historyOpen && (
        <ModalPortal>
          <div
            onClick={() => setHistoryOpen(false)}
            className="fixed inset-0 z-[9999] flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-sm"
          >
            <div
              role="dialog"
              aria-modal="true"
              aria-labelledby="ai-txt-history-title"
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-2xl bg-white border border-slate-200 rounded-3xl shadow-2xl overflow-hidden flex flex-col max-h-[80vh]"
            >
              <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Clock className="w-4 h-4 text-primary" />
                  <h4 id="ai-txt-history-title" className="text-sm font-bold text-slate-900 m-0">
                    AI.txt Version History
                  </h4>
                </div>
                <button
                  type="button"
                  onClick={() => setHistoryOpen(false)}
                  aria-label="Close history modal"
                  className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-600 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="p-5 overflow-y-auto flex-1">
                {historyLoading ? (
                  <p className="text-xs text-slate-500 text-center py-6">Loading history...</p>
                ) : historyLogs.length === 0 ? (
                  <p className="text-xs text-slate-500 text-center py-6">No history entries yet.</p>
                ) : (
                  <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden">
                    {historyLogs.map((log) => (
                      <div key={log.id} className="p-3 flex flex-wrap items-center justify-between gap-2 bg-white">
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-bold text-slate-800 uppercase">{log.action}</span>
                            <span className="text-[10px] font-mono text-slate-500">v{log.contentVersion}</span>
                            <span className="text-[10px] font-extrabold uppercase px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 border border-slate-200">
                              {log.result}
                            </span>
                          </div>
                          <span className="text-[11px] text-slate-500 block mt-0.5">
                            {formatTimestamp(log.createdAt)} · {formatBytes(log.fileSizeBytes)}
                            {log.userId ? ` · by ${log.userId}` : ''}
                          </span>
                        </div>
                        {log.hasSnapshot && (
                          <button
                            type="button"
                            onClick={() => handleRestoreVersion(log)}
                            className="px-3 py-1.5 rounded-xl bg-white border border-slate-300 hover:bg-slate-100 text-[11px] font-bold text-slate-700 cursor-pointer"
                          >
                            Restore
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </ModalPortal>
      )}

      <ConfirmModal config={confirmConfig} onClose={() => setConfirmConfig(null)} />
    </section>
  );
}
