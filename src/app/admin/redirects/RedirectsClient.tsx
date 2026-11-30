'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  Bot,
  Check,
  Clock,
  CornerDownRight,
  Download,
  FileSpreadsheet,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import {
  listRedirectsAction,
  saveRedirectAction,
  disableRedirectAction,
  enableRedirectAction,
  deleteRedirectAction,
  updateNotFoundHitStatusAction,
  deleteNotFoundHitAction,
} from '@/actions/redirectActions';
import { WaveAnalyticsChart, chartDays, dailySeries } from '@/components/admin/WaveAnalyticsChart';
import ModalPortal from '@/components/ui/ModalPortal';

type RedirectSnapshot = Awaited<ReturnType<typeof listRedirectsAction>>;
type Rule = RedirectSnapshot['rules'][number];
type Hit = RedirectSnapshot['hits'][number];
type TopPath = RedirectSnapshot['topPaths'][number];
type RedirectStats = RedirectSnapshot['stats'];

const REDIRECT_CODES = [
  { code: 301, label: '301 Moved Permanently (SEO Standard)' },
  { code: 308, label: '308 Permanent Redirect (Method Preserved)' },
  { code: 302, label: '302 Found (Temporary)' },
  { code: 307, label: '307 Temporary Redirect (Method Preserved)' },
] as const;

function getCodeBadge(code: number) {
  switch (code) {
    case 301:
      return {
        label: '301 Permanent',
        badgeClass: 'bg-blue-50 text-blue-700 border-blue-200',
      };
    case 308:
      return {
        label: '308 Permanent',
        badgeClass: 'bg-indigo-50 text-indigo-700 border-indigo-200',
      };
    case 302:
      return {
        label: '302 Temporary',
        badgeClass: 'bg-slate-100 text-slate-700 border-slate-300',
      };
    case 307:
      return {
        label: '307 Temporary',
        badgeClass: 'bg-amber-50 text-amber-700 border-amber-200',
      };
    default:
      return {
        label: `${code}`,
        badgeClass: 'bg-gray-100 text-gray-700 border-gray-300',
      };
  }
}

function formatHitDate(value: Date | string | null | undefined): string {
  const date = value ? new Date(value) : null;
  if (!date || Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString('en-US', {
    month: 'short',
    day: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: true,
  });
}

function formatRelativeAge(value: Date | string | null | undefined, nowMs: number): string {
  const date = value ? new Date(value) : null;
  if (!date || Number.isNaN(date.getTime())) return '';
  const diffSec = Math.max(0, Math.floor((nowMs - date.getTime()) / 1000));
  if (diffSec < 60) return 'Just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHours = Math.floor(diffMin / 60);
  if (diffHours < 24) return `${diffHours}h ago`;
  const diffDays = Math.floor(diffHours / 24);
  if (diffDays < 30) return `${diffDays}d ago`;
  const diffMonths = Math.floor(diffDays / 30);
  return `${diffMonths}mo ago`;
}

function toNavigableHref(rawUrl: string): string | null {
  const trimmed = (rawUrl || '').trim();
  if (!trimmed) return null;
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  if (trimmed.startsWith('/')) return trimmed;
  return null;
}

function UrlCapsuleArrow({ url, title = 'Open URL in new tab' }: { url: string; title?: string }) {
  const href = toNavigableHref(url);
  if (!href) return null;
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      title={title}
      aria-label={`${title}: ${url}`}
      onClick={(e) => e.stopPropagation()}
      className="inline-flex shrink-0 items-center justify-center rounded-full border border-slate-200 bg-blue-50 px-2 py-0.5 text-[10px] font-bold text-slate-600 transition-colors hover:border-blue-300 hover:bg-blue-100 hover:text-blue-700"
    >
      <ArrowUpRight className="h-3 w-3" />
    </a>
  );
}

type ExportCell = string | number;

function escapeCsvCell(value: ExportCell): string {
  let text = String(value ?? '');
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return `"${text.replace(/"/g, '""')}"`;
}

function escapeXml(value: ExportCell): string {
  return String(value ?? '')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function xmlRow(values: ExportCell[], isHeader = false): string {
  const style = isHeader ? ' ss:StyleID="Header"' : '';
  return `<Row${style}>${values.map(value => {
    const type = typeof value === 'number' && Number.isFinite(value) ? 'Number' : 'String';
    return `<Cell><Data ss:Type="${type}">${escapeXml(value)}</Data></Cell>`;
  }).join('')}</Row>`;
}

function downloadFile(filename: string, content: BlobPart, type: string) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export default function RedirectsClient({
  initialRules,
  initialHits,
  initialStats,
  initialTopPaths,
  initialDailyPaths,
  initialNowMs,
}: {
  initialRules: Rule[];
  initialHits: Hit[];
  initialStats?: RedirectStats;
  initialTopPaths: TopPath[];
  initialDailyPaths: { day: string; count: number }[];
  initialNowMs: number;
}) {
  const [rules, setRules] = useState(initialRules);
  const [hits, setHits] = useState(initialHits);
  const [topPaths, setTopPaths] = useState(initialTopPaths);
  const [dailyPaths, setDailyPaths] = useState(initialDailyPaths);
  const [nowMs, setNowMs] = useState(initialNowMs);
  const [stats, setStats] = useState<RedirectStats>(
    initialStats ?? {
      totalHits: initialHits.length,
      unresolvedHits: initialHits.filter(h => h.status === 'unresolved').length,
      resolvedHits: initialHits.filter(h => h.status === 'resolved').length,
      ignoredHits: initialHits.filter(h => h.status === 'ignored').length,
    }
  );

  const [activeTab, setActiveTab] = useState<'404' | 'redirects'>('404');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [trafficFilter, setTrafficFilter] = useState('all');
  const [codeFilter, setCodeFilter] = useState('all');
  const [lastSynced, setLastSynced] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  // Popup modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<number | undefined>();
  const [source, setSource] = useState('');
  const [destination, setDestination] = useState('');
  const [httpCode, setHttpCode] = useState<number>(301);
  const [notes, setNotes] = useState('');
  const [modalError, setModalError] = useState('');

  const refresh = useCallback(async () => {
    try {
      const data = await listRedirectsAction();
      setRules(data.rules);
      setHits(data.hits);
      setStats(data.stats);
      setTopPaths(data.topPaths);
      setDailyPaths(data.dailyPaths);
      setNowMs(Date.now());
      setLastSynced(new Date().toLocaleTimeString());
    } catch {
      setError('Could not refresh redirect data. Check the database and try again.');
    }
  }, []);

  const busyRef = useRef(false);
  useEffect(() => {
    busyRef.current = busy;
  }, [busy]);

  useEffect(() => {
    const id = window.setInterval(() => {
      if (document.visibilityState === 'visible' && !busyRef.current) {
        void refresh();
      } else {
        setNowMs(Date.now());
      }
    }, 30000);
    return () => window.clearInterval(id);
  }, [refresh]);

  useEffect(() => {
    if (!modalOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) setModalOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [modalOpen, busy]);

  const openCreateModal = useCallback((prefill?: {
    id?: number;
    sourcePath?: string;
    destinationPath?: string;
    httpCode?: number;
    notes?: string | null;
  }) => {
    setEditing(prefill?.id);
    setSource(prefill?.sourcePath ?? '');
    setDestination(prefill?.destinationPath ?? '');
    setHttpCode(prefill?.httpCode ?? 301);
    setNotes(prefill?.notes ?? '');
    setModalError('');
    setModalOpen(true);
  }, []);

  const closeModal = useCallback(() => {
    if (busy) return;
    setModalOpen(false);
    setModalError('');
  }, [busy]);

  const days = useMemo(() => chartDays(14), []);
  const lastSeenPaths = useMemo(
    () => days.keys.map(key => dailyPaths.find(row => row.day === key)?.count || 0),
    [days.keys, dailyPaths]
  );
  const createdRules = useMemo(() => dailySeries(rules, days.keys, r => r.createdAt), [rules, days.keys]);

  const filteredRules = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rules.filter(r => {
      const matchesStatus = statusFilter === 'all' || r.status === statusFilter;
      const matchesCode = codeFilter === 'all' || String(r.httpCode) === codeFilter;
      const matchesSearch =
        !q ||
        `${r.sourcePath} ${r.destinationPath} ${r.notes || ''}`.toLowerCase().includes(q);
      return matchesStatus && matchesCode && matchesSearch;
    });
  }, [rules, statusFilter, codeFilter, search]);

  const filteredHits = useMemo(() => {
    const q = search.trim().toLowerCase();
    return hits.filter(h => {
      const matchesStatus = statusFilter === 'all' || h.status === statusFilter;
      const traffic = (h.trafficType || 'unknown').toLowerCase();
      const matchesTraffic =
        trafficFilter === 'all' ||
        (trafficFilter === 'human' && traffic === 'human') ||
        (trafficFilter === 'bot' && traffic !== 'human') ||
        traffic === trafficFilter.toLowerCase();
      const matchesSearch =
        !q ||
        `${h.requestPath} ${h.linkedRedirectTarget || ''} ${h.referer || ''} ${h.trafficType || ''}`
          .toLowerCase()
          .includes(q);
      return matchesStatus && matchesTraffic && matchesSearch;
    });
  }, [hits, statusFilter, trafficFilter, search]);

  const exportRows = () => ({
    rules: filteredRules.map(r => [
      r.sourcePath,
      r.destinationPath,
      r.httpCode,
      r.status,
      Number(r.hits || 0),
      r.notes || '',
      formatHitDate(r.createdAt),
    ] as ExportCell[]),
    hits: filteredHits.map(h => [
      h.requestPath,
      h.linkedRedirectTarget || '',
      h.status,
      h.trafficType || 'unknown',
      Number(h.hits || 0),
      h.referer || 'Direct / Unknown',
      formatHitDate(h.lastSeen),
    ] as ExportCell[]),
  });

  const exportCsv = () => {
    const { rules: ruleRows, hits: hitRows } = exportRows();
    const rows: ExportCell[][] =
      activeTab === '404'
        ? [
            ['Broken URL Path', 'Redirects To', 'Status', 'Traffic Type', 'Hits', 'Referer / Source', 'Last Detected'],
            ...hitRows,
          ]
        : [
            ['Source Path', 'Destination Target', 'HTTP Code', 'Status', 'Hits', 'Notes', 'Created At'],
            ...ruleRows,
          ];
    const filename =
      activeTab === '404' ? '404-detections.csv' : 'url-redirects.csv';
    const csv = `\uFEFF${rows.map(row => row.map(escapeCsvCell).join(',')).join('\r\n')}`;
    downloadFile(filename, csv, 'text/csv;charset=utf-8');
  };

  const exportExcel = () => {
    const { rules: ruleRows, hits: hitRows } = exportRows();
    const workbook = `<?xml version="1.0"?>
<?mso-application progid="Excel.Sheet"?>
<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">
  <Styles><Style ss:ID="Header"><Font ss:Bold="1"/></Style></Styles>
  <Worksheet ss:Name="404 Pages"><Table>
    ${xmlRow(['Broken URL Path', 'Redirects To', 'Status', 'Traffic Type', 'Hits', 'Referer / Source', 'Last Detected'], true)}
    ${hitRows.map(row => xmlRow(row)).join('')}
  </Table></Worksheet>
  <Worksheet ss:Name="URL Redirects"><Table>
    ${xmlRow(['Source Path', 'Destination Target', 'HTTP Code', 'Status', 'Hits', 'Notes', 'Created At'], true)}
    ${ruleRows.map(row => xmlRow(row)).join('')}
  </Table></Worksheet>
</Workbook>`;
    downloadFile('redirects-and-404-pages.xls', workbook, 'application/vnd.ms-excel;charset=utf-8');
  };

  async function perform(action: () => Promise<{ success: boolean; error?: string }>) {
    setBusy(true);
    setError('');
    try {
      const result = await action();
      if (!result.success) {
        setError(result.error || 'Action failed.');
        return false;
      }
      await refresh();
      return true;
    } catch {
      setError('The request failed. Please check your connection and try again.');
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function handleModalSubmit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setModalError('');
    try {
      const result = await saveRedirectAction({
        id: editing,
        sourcePath: source,
        destinationPath: destination,
        httpCode,
        notes,
      });
      if (!result.success) {
        setModalError(result.error || 'Could not save redirect.');
        return;
      }
      await refresh();
      setModalOpen(false);
    } catch {
      setModalError('The request failed. Please check your connection and try again.');
    } finally {
      setBusy(false);
    }
  }

  const handleTabChange = (tab: '404' | 'redirects') => {
    setActiveTab(tab);
    setStatusFilter('all');
  };

  const activeExportCount = activeTab === '404' ? filteredHits.length : filteredRules.length;

  return (
    <div className="space-y-5 p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Redirects &amp; 404 Center</h1>
          <p className="text-sm text-gray-500">
            Monitor 404 detections in real time and manage canonical URL redirect rules.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={() => void refresh()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-bold text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-60 cursor-pointer"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${busy ? 'animate-spin' : ''}`} />
            Refresh data
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => openCreateModal()}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#020E43] px-4 py-2 text-xs font-bold text-white shadow-xs transition-colors disabled:opacity-60 cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" />
            Add Redirect Rule
          </button>
        </div>
      </div>

      {error && (
        <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">
          {error}
        </p>
      )}
      {lastSynced && (
        <p aria-live="polite" className="text-xs text-gray-500">
          Last synced at {lastSynced} (auto-refresh every 30 seconds while visible)
        </p>
      )}

      <div className="grid gap-4 sm:grid-cols-3">
        {([
          ['404 unique paths', stats.totalHits],
          ['Unresolved 404 paths', stats.unresolvedHits],
          ['Active redirects', rules.filter(r => r.status === 'active').length],
        ] as const).map(([label, value]) => (
          <div key={label} className="rounded-2xl border border-slate-200 bg-white p-4">
            <p className="text-xs text-gray-500">{label}</p>
            <p className="text-3xl font-bold text-[#071644]">{value}</p>
          </div>
        ))}
      </div>

      <div className="grid gap-4 xl:grid-cols-2">
        <WaveAnalyticsChart
          compact
          title="404 paths and redirect rule activity"
          description="404 series groups unique paths by last observed date; redirects show rules created daily, not hit-by-hit traffic."
          labels={days.labels}
          series={[
            { name: '404 URLs last seen', values: lastSeenPaths },
            { name: 'Redirects created', values: createdRules },
          ]}
        />
        <WaveAnalyticsChart
          compact
          title="Most requested missing URLs"
          description="Ranked by total recorded 404 hits, not chronological."
          mode="categories"
          labels={topPaths.map((_, i) => `#${i + 1}`)}
          series={[{ name: 'Total recorded 404 hits', values: topPaths.map(h => Number(h.hits || 0)) }]}
          emptyText="No recorded 404 paths"
        />
      </div>

      {/* KingTravelNextJS-style unified card: Tabs + Toolbar + Table */}
      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
        <div className="flex flex-col gap-3 border-b border-slate-200 bg-white p-4 lg:flex-row lg:items-center lg:justify-between">
          {/* Pill Tabs */}
          <div className="inline-flex w-fit items-center gap-1 rounded-xl bg-slate-100 p-1">
            <button
              type="button"
              onClick={() => handleTabChange('404')}
              className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-bold transition-all cursor-pointer ${
                activeTab === '404'
                  ? 'bg-[#020E43] text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <AlertTriangle className={`h-3.5 w-3.5 ${activeTab === '404' ? 'text-red-500' : 'text-slate-400'}`} />
              <span>404 Pages</span>
              <span className="rounded-full bg-red-50 px-2 py-0.5 text-[10px] font-extrabold text-red-700">
                {hits.length}
              </span>
            </button>
            <button
              type="button"
              onClick={() => handleTabChange('redirects')}
              className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-bold transition-all cursor-pointer ${
                activeTab === 'redirects'
                  ? 'bg-[#020E43] text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <CornerDownRight className={`h-3.5 w-3.5 ${activeTab === 'redirects' ? 'text-emerald-700' : 'text-slate-400'}`} />
              <span>URL Redirects</span>
              <span className="rounded-full bg-slate-200/80 px-2 py-0.5 text-[10px] font-extrabold text-slate-700">
                {rules.length}
              </span>
            </button>
          </div>

          {/* Search, Filters & Export */}
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative min-w-[220px] flex-1 sm:flex-initial">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                aria-label="Search path, target, or referer"
                value={search}
                onChange={e => setSearch(e.target.value)}
                placeholder="Search path, target, or referer..."
                className="w-full rounded-full border border-slate-200 bg-white py-2 pl-8 pr-3.5 text-xs text-slate-800 outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/10"
              />
            </div>

            <select
              aria-label="Filter status"
              value={statusFilter}
              onChange={e => setStatusFilter(e.target.value)}
              className="rounded-full border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 outline-none cursor-pointer focus:border-emerald-600"
            >
              <option value="all">All Statuses</option>
              {activeTab === '404' ? (
                <>
                  <option value="unresolved">Unresolved</option>
                  <option value="resolved">Resolved</option>
                  <option value="ignored">Ignored</option>
                </>
              ) : (
                <>
                  <option value="active">Active</option>
                  <option value="disabled">Disabled</option>
                </>
              )}
            </select>

            {activeTab === '404' ? (
              <select
                aria-label="Filter traffic type"
                value={trafficFilter}
                onChange={e => setTrafficFilter(e.target.value)}
                className="rounded-full border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 outline-none cursor-pointer focus:border-emerald-600"
              >
                <option value="all">All Traffic Types</option>
                <option value="human">Human</option>
                <option value="bot">All Automated Bots</option>
                <option value="Unknown Automated Bot">Unknown Automated Bot</option>
                <option value="Googlebot">Googlebot</option>
                <option value="Bingbot">Bingbot</option>
              </select>
            ) : (
              <select
                aria-label="Filter HTTP code"
                value={codeFilter}
                onChange={e => setCodeFilter(e.target.value)}
                className="rounded-full border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 outline-none cursor-pointer focus:border-emerald-600"
              >
                <option value="all">All HTTP Codes</option>
                <option value="301">301 (Permanent)</option>
                <option value="308">308 (Permanent)</option>
                <option value="302">302 (Temporary)</option>
                <option value="307">307 (Temporary)</option>
              </select>
            )}

            <button
              type="button"
              onClick={exportCsv}
              className="inline-flex items-center gap-1.5 rounded-full border border-[#020E43] bg-[#020E43] px-3.5 py-2 text-xs font-bold text-white transition-colors cursor-pointer"
              title="Export currently filtered rows as CSV"
            >
              <Download className="h-3.5 w-3.5" />
              Export CSV ({activeExportCount})
            </button>

            <button
              type="button"
              onClick={exportExcel}
              className="inline-flex items-center gap-1.5 rounded-full border border-amber-200 bg-amber-50 text-amber-600 px-3.5 py-2 text-xs font-bold text-slate-700 transition-colors hover:bg-amber-100 cursor-pointer"
              title="Export both 404 Pages and URL Redirects to Excel"
            >
              <FileSpreadsheet className="h-3.5 w-3.5" />
              Excel
            </button>
          </div>
        </div>

        {activeTab === '404' ? (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[960px] text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/75 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  <th className="px-4 py-3">Broken URL Path</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-center">Hits</th>
                  <th className="px-4 py-3">Referer / Source</th>
                  <th className="px-4 py-3">Last Detected (Real-Time)</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredHits.map(h => {
                  const isHuman = (h.trafficType || '').toLowerCase() === 'human';
                  const trafficLabel = h.trafficType && h.trafficType !== 'unknown' ? h.trafficType : 'Unknown Automated Bot';
                  return (
                    <tr key={h.id} className="align-top transition-colors hover:bg-slate-50/60">
                      <td className="max-w-[340px] px-4 py-3.5">
                        <div className="flex items-center gap-2">
                          <span className="break-all font-mono text-xs font-semibold text-slate-800">
                            {h.requestPath}
                          </span>
                          <UrlCapsuleArrow url={h.requestPath} title="Open broken URL in new tab" />
                        </div>
                        {h.linkedRedirectTarget && (
                          <div className="mt-1.5 flex items-center gap-1.5 text-[11px] font-semibold text-emerald-700">
                            <CornerDownRight className="h-3 w-3 shrink-0" />
                            <span className="truncate font-mono">
                              Redirects to: {h.linkedRedirectTarget}
                            </span>
                            <UrlCapsuleArrow
                              url={h.linkedRedirectTarget}
                              title="Open redirect target in new tab"
                            />
                          </div>
                        )}
                      </td>

                      <td className="px-4 py-3.5 whitespace-nowrap">
                        <div className="flex flex-col items-start gap-1.5">
                          {h.status === 'resolved' ? (
                            <span className="inline-flex items-center gap-1 rounded-full border border-blue-200 bg-blue-50 px-2.5 py-0.5 text-[11px] font-bold text-blue-700">
                              <Check className="h-3 w-3" />
                              Resolved
                            </span>
                          ) : h.status === 'ignored' ? (
                            <span className="inline-flex items-center rounded-full border border-slate-200 bg-slate-100 px-2.5 py-0.5 text-[11px] font-bold text-slate-600">
                              Ignored
                            </span>
                          ) : (
                            <span className="inline-flex items-center rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-[11px] font-bold text-amber-700">
                              Unresolved
                            </span>
                          )}

                          <span
                            className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                              isHuman
                                ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                                : 'border-emerald-200 bg-emerald-50/60 text-emerald-800'
                            }`}
                          >
                            {!isHuman && <Bot className="h-3 w-3" />}
                            {trafficLabel}
                          </span>
                        </div>
                      </td>

                      <td className="px-4 py-3.5 text-center">
                        <span className="inline-flex min-w-7 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-xs font-extrabold text-slate-800">
                          {h.hits}
                        </span>
                      </td>

                      <td className="max-w-[220px] px-4 py-3.5 text-xs text-slate-500">
                        {h.referer ? (
                          <div className="flex items-center gap-1.5">
                            <span className="truncate font-mono text-[11px] text-slate-700" title={h.referer}>
                              {h.referer}
                            </span>
                            <UrlCapsuleArrow url={h.referer} title="Open referer in new tab" />
                          </div>
                        ) : (
                          <span className="italic text-slate-400">Direct / Unknown</span>
                        )}
                      </td>

                      <td className="px-4 py-3.5 whitespace-nowrap">
                        <div suppressHydrationWarning className="text-xs font-semibold text-slate-700">
                          {formatHitDate(h.lastSeen)}
                        </div>
                        <div className="mt-1 inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700">
                          <Clock className="h-3 w-3" />
                          <span>{formatRelativeAge(h.lastSeen, nowMs)}</span>
                        </div>
                      </td>

                      <td className="px-4 py-3.5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center justify-end gap-2">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() =>
                              openCreateModal({
                                id: h.linkedRedirectId ?? undefined,
                                sourcePath: h.requestPath,
                                destinationPath: h.linkedRedirectTarget ?? '',
                                httpCode: 301,
                              })
                            }
                            className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-bold text-emerald-800 transition-colors hover:bg-emerald-100 disabled:opacity-50 cursor-pointer"
                          >
                            <CornerDownRight className="h-3.5 w-3.5" />
                            {h.linkedRedirectId ? 'Edit Redirect' : 'Create Redirect'}
                          </button>

                          <button
                            type="button"
                            disabled={busy}
                            title={h.status === 'unresolved' ? 'Ignore 404 path' : 'Reopen as unresolved'}
                            aria-label={h.status === 'unresolved' ? 'Ignore 404 path' : 'Reopen as unresolved'}
                            onClick={() =>
                              void perform(() =>
                                updateNotFoundHitStatusAction(
                                  h.id,
                                  h.status === 'unresolved' ? 'ignored' : 'unresolved'
                                )
                              )
                            }
                            className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-red-500 transition-colors hover:bg-red-50 disabled:opacity-50 cursor-pointer"
                          >
                            <X className="h-4 w-4" />
                          </button>

                          <button
                            type="button"
                            disabled={busy}
                            title="Delete 404 record"
                            aria-label="Delete 404 record"
                            onClick={() => {
                              if (window.confirm(`Archive 404 record ${h.requestPath}?`)) {
                                void perform(() => deleteNotFoundHitAction(h.id));
                              }
                            }}
                            className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-red-600 transition-colors hover:bg-red-50 hover:text-red-700 disabled:opacity-50 cursor-pointer"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {filteredHits.length === 0 && (
              <p className="p-8 text-center text-sm text-gray-500">No matching 404 pages found.</p>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[960px] text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/75 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  <th className="px-4 py-3">Source Path</th>
                  <th className="px-4 py-3">Destination Target</th>
                  <th className="px-4 py-3">HTTP Code</th>
                  <th className="px-4 py-3">Status &amp; Hits</th>
                  <th className="px-4 py-3">Notes</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredRules.map(r => {
                  const badge = getCodeBadge(r.httpCode);
                  const isExternal = /^https?:\/\//i.test(r.destinationPath);
                  return (
                    <tr key={r.id} className="align-top transition-colors hover:bg-slate-50/60">
                      <td className="max-w-[260px] px-4 py-3.5">
                        <div className="flex items-center gap-2">
                          <span className="break-all font-mono text-xs font-semibold text-slate-800">
                            {r.sourcePath}
                          </span>
                          <UrlCapsuleArrow url={r.sourcePath} title="Test source URL in new tab" />
                        </div>
                      </td>

                      <td className="max-w-[280px] px-4 py-3.5">
                        <div className="flex items-center gap-2">
                          <span className="break-all font-mono text-xs text-emerald-800">
                            {r.destinationPath}
                          </span>
                          <UrlCapsuleArrow
                            url={r.destinationPath}
                            title="Open destination target in new tab"
                          />
                        </div>
                        {isExternal && (
                          <span className="mt-1 inline-block rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600">
                            External URL
                          </span>
                        )}
                      </td>

                      <td className="px-4 py-3.5 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold ${badge.badgeClass}`}
                        >
                          {badge.label}
                        </span>
                      </td>

                      <td className="px-4 py-3.5 whitespace-nowrap">
                        <div className="flex items-center gap-2">
                          <span
                            className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-bold ${
                              r.status === 'active'
                                ? 'bg-emerald-50 text-emerald-700'
                                : 'bg-slate-100 text-slate-600'
                            }`}
                          >
                            {r.status === 'active' ? 'Active' : 'Disabled'}
                          </span>
                          <span className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-bold text-slate-700">
                            {Number(r.hits || 0)} hits
                          </span>
                        </div>
                      </td>

                      <td className="max-w-[200px] px-4 py-3.5 text-xs text-slate-600">
                        {r.notes ? (
                          <span className="line-clamp-2" title={r.notes}>
                            {r.notes}
                          </span>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>

                      <td className="px-4 py-3.5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center justify-end gap-2">
                          <button
                            disabled={busy}
                            type="button"
                            title="Edit redirect"
                            aria-label="Edit redirect"
                            className="inline-flex items-center gap-1 rounded-full border border-blue-200 bg-blue-50 px-2.5 py-1 text-xs font-bold text-blue-700 transition-colors hover:bg-blue-100 cursor-pointer"
                            onClick={() =>
                              openCreateModal({
                                id: r.id,
                                sourcePath: r.sourcePath,
                                destinationPath: r.destinationPath,
                                httpCode: r.httpCode,
                                notes: r.notes,
                              })
                            }
                          >
                            <Pencil className="h-3 w-3" />
                            Edit
                          </button>

                          {r.status === 'active' ? (
                            <button
                              type="button"
                              disabled={busy}
                              className="rounded-full border border-amber-200 bg-amber-50 px-2.5 py-1 text-xs font-bold text-amber-800 transition-colors hover:bg-amber-100 cursor-pointer"
                              onClick={() => void perform(() => disableRedirectAction(r.id))}
                            >
                              Disable
                            </button>
                          ) : (
                            <button
                              type="button"
                              disabled={busy}
                              className="rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-xs font-bold text-emerald-800 transition-colors hover:bg-emerald-100 cursor-pointer"
                              onClick={() => void perform(() => enableRedirectAction(r.id))}
                            >
                              Enable
                            </button>
                          )}

                          <button
                            type="button"
                            disabled={busy}
                            title="Delete redirect"
                            aria-label="Delete redirect"
                            className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-red-500 transition-colors hover:bg-red-50 cursor-pointer"
                            onClick={() => {
                              if (window.confirm(`Archive redirect ${r.sourcePath}?`)) {
                                void perform(() => deleteRedirectAction(r.id));
                              }
                            }}
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {filteredRules.length === 0 && (
              <p className="p-8 text-center text-sm text-gray-500">No matching redirect rules found.</p>
            )}
          </div>
        )}
      </div>

      {/* KingTravelNextJS Popup Modal */}
      {modalOpen && (
        <ModalPortal>
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="redirect-modal-title"
            className="fixed inset-0 z-[99999] flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs animate-in fade-in duration-150"
            onMouseDown={(e) => {
              if (e.target === e.currentTarget) closeModal();
            }}
          >
            <div className="w-full max-w-xl rounded-3xl bg-white p-6 shadow-2xl sm:p-7">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <h2 id="redirect-modal-title" className="text-xl font-extrabold text-slate-900">
                    {editing ? 'Edit Canonical URL Redirect Rule' : 'Add Canonical URL Redirect Rule'}
                  </h2>
                  <p className="mt-1 text-xs text-slate-500">
                    Point obsolete or broken paths to active canonical pages.
                  </p>
                </div>
                <button
                  type="button"
                  aria-label="Close modal"
                  onClick={closeModal}
                  className="rounded-full p-1.5 text-white transition-colors bg-red-600 hover:bg-red-700 cursor-pointer"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>

              {modalError && (
                <div
                  role="alert"
                  className="mt-4 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-semibold text-red-700"
                >
                  {modalError}
                </div>
              )}

              <form onSubmit={handleModalSubmit} className="mt-5 space-y-4">
                <div>
                  <label
                    htmlFor="redirect-source-path"
                    className="block text-[11px] font-extrabold uppercase tracking-wider text-slate-700"
                  >
                    Source Path (From)
                  </label>
                  <input
                    id="redirect-source-path"
                    required
                    autoFocus
                    value={source}
                    onChange={(e) => setSource(e.target.value)}
                    placeholder="/old-broken-page"
                    className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 font-mono text-sm text-slate-900 outline-none focus:border-blue-700 focus:ring-2 focus:ring-blue-700/15"
                  />
                  <p className="mt-1 text-[11px] text-slate-400">
                    Any request matching this exact path will trigger the redirect.
                  </p>
                </div>

                <div>
                  <label
                    htmlFor="redirect-destination-target"
                    className="block text-[11px] font-extrabold uppercase tracking-wider text-slate-700"
                  >
                    Destination Target (To)
                  </label>
                  <input
                    id="redirect-destination-target"
                    required
                    value={destination}
                    onChange={(e) => setDestination(e.target.value)}
                    placeholder="/packages/umrah-2026 or https://..."
                    className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 font-mono text-sm text-slate-900 outline-none focus:border-blue-700 focus:ring-2 focus:ring-blue-700/15"
                  />
                  <p className="mt-1 text-[11px] text-slate-400">
                    Can be an internal path (e.g. /contact) or full external URL.
                  </p>
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="redirect-http-code"
                      className="block text-[11px] font-extrabold uppercase tracking-wider text-slate-700"
                    >
                      HTTP Status Code
                    </label>
                    <select
                      id="redirect-http-code"
                      value={httpCode}
                      onChange={(e) => setHttpCode(Number(e.target.value))}
                      className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-xs font-semibold text-slate-800 outline-none cursor-pointer focus:border-blue-700 focus:ring-2 focus:ring-blue-700/15"
                    >
                      {REDIRECT_CODES.map(c => (
                        <option key={c.code} value={c.code}>
                          {c.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label
                      htmlFor="redirect-internal-notes"
                      className="block text-[11px] font-extrabold uppercase tracking-wider text-slate-700"
                    >
                      Internal Notes (Optional)
                    </label>
                    <input
                      id="redirect-internal-notes"
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                      placeholder="e.g. Legacy WordPress migration"
                      maxLength={500}
                      className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs text-slate-800 outline-none focus:border-blue-700 focus:ring-2 focus:ring-blue-700/15"
                    />
                  </div>
                </div>

                <div className="flex items-center justify-end gap-2.5 border-t border-slate-100 pt-4">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={closeModal}
                    className="rounded-full border border-slate-200 bg-white px-5 py-2.5 text-xs font-bold text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={busy}
                    className="rounded-full bg-[#020E43] px-5 py-2.5 text-xs font-bold text-white shadow-xs transition-colors disabled:opacity-60 cursor-pointer"
                  >
                    {busy ? 'Saving…' : 'Save & Activate Redirect'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        </ModalPortal>
      )}
    </div>
  );
}
