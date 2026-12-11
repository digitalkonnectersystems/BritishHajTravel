'use client';

import { useEffect, useState } from 'react';
import { updateEnquiryStatus, deleteEnquiryAction, bulkDeleteEnquiryAction, getEnquiriesList } from '@/actions/enquiryActions';
import { useAdminSession } from '@/components/admin/AdminSessionProvider';
import { canDeleteEnquiries } from '@/lib/adminRoleAccess';
import ConfirmModal, { ConfirmModalConfig } from '@/components/ui/ConfirmModal';
import ModalPortal from '@/components/ui/ModalPortal';
import { Trash2, Search, Filter, Eye, X, Mail, Download } from 'lucide-react';
import { WaveAnalyticsChart, chartDays, dailySeries } from '@/components/admin/WaveAnalyticsChart';
import { ENQUIRY_FORM_CATALOG, enquiryFormKey, enquiryFormLabel } from '@/lib/formEnquiryCatalog';

interface EnquiriesClientProps {
  initialEnquiries: any[];
}

const FORM_TAG_CONFIG: Record<string, { label: string; bg: string; text: string; border: string }> = {
  quote_request: { label: 'Quote Request', bg: 'bg-blue-50', text: 'text-blue-700', border: 'border-blue-200' },
  package_enquiry: { label: 'Package Booking', bg: 'bg-emerald-50', text: 'text-emerald-700', border: 'border-emerald-200' },
  general_contact: { label: 'Contact Message', bg: 'bg-purple-50', text: 'text-purple-700', border: 'border-purple-200' },
  visa_enquiry: { label: 'Visa Inquiry', bg: 'bg-sky-50', text: 'text-sky-700', border: 'border-sky-200' },
  flight_enquiry: { label: 'Flight Inquiry', bg: 'bg-amber-50', text: 'text-amber-700', border: 'border-amber-200' },
};

type EnquiryDateFilter = 'all' | 'today' | 'weekly' | 'monthly' | 'yearly';

function isWithinDateFilter(value: unknown, filter: EnquiryDateFilter, now: Date): boolean {
  if (filter === 'all') return true;
  if (!value) return false;

  const date = value instanceof Date ? value : new Date(String(value));
  if (Number.isNaN(date.getTime()) || date > now) return false;

  const start = new Date(now);
  start.setHours(0, 0, 0, 0);
  if (filter === 'weekly') {
    const daysSinceMonday = (start.getDay() + 6) % 7;
    start.setDate(start.getDate() - daysSinceMonday);
  } else if (filter === 'monthly') {
    start.setDate(1);
  } else if (filter === 'yearly') {
    start.setMonth(0, 1);
  }
  return date >= start;
}

function csvCell(value: unknown): string {
  let text = value === null || value === undefined ? '' : String(value);
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return `"${text.replace(/"/g, '""')}"`;
}

function normalizeMessageField(label: string): string {
  return label.trim().replace(/\s+/g, ' ').toLowerCase();
}

function parseMessageFields(message: unknown): Map<string, { label: string; value: string }> {
  const fields = new Map<string, { label: string; value: string }>();
  if (typeof message !== 'string') return fields;

  let currentKey: string | null = null;
  for (const line of message.split(/\r?\n/)) {
    const match = line.match(/^([^:\r\n]{1,80}):\s*(.*)$/);
    if (match) {
      const label = match[1].trim();
      const key = normalizeMessageField(label);
      if (!key) continue;

      const previous = fields.get(key);
      fields.set(key, {
        label: previous?.label || label,
        value: previous ? `${previous.value}\n${match[2]}` : match[2],
      });
      currentKey = key;
    } else if (currentKey && line.trim()) {
      const field = fields.get(currentKey)!;
      field.value += `\n${line}`;
    } else {
      currentKey = null;
    }
  }
  return fields;
}

export default function EnquiriesClient({ initialEnquiries }: EnquiriesClientProps) {
  const currentUser = useAdminSession();
  const allowDelete = canDeleteEnquiries(currentUser.role);
  const [enquiries, setEnquiries] = useState<any[]>(initialEnquiries);
  const [refreshError, setRefreshError] = useState('');
  useEffect(() => {
    let alive = true;
    let pending = false;
    const sync = async () => {
      if (!alive || pending || document.visibilityState !== 'visible') return;
      pending = true;
      try {
        const latest = await getEnquiriesList();
        if (alive) {
          setEnquiries(latest);
          const latestIds = new Set(latest.map((item: any) => item.id));
          setSelectedIds((previous) => new Set([...previous].filter((id) => latestIds.has(id))));
          setRefreshError('');
        }
      } catch {
        if (alive) setRefreshError('Latest enquiries could not be fetched.');
      } finally { pending = false; }
    };
    const interval = window.setInterval(() => void sync(), 30000);
    document.addEventListener('visibilitychange', sync);
    return () => { alive = false; window.clearInterval(interval); document.removeEventListener('visibilitychange', sync); };
  }, []);

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [formTypeTab, setFormTypeTab] = useState('all');
  const [dateFilter, setDateFilter] = useState<EnquiryDateFilter>('all');
  const [saveMsg, setSaveMsg] = useState<string | null>(null);
  const [confirmConfig, setConfirmConfig] = useState<ConfirmModalConfig | null>(null);
  const [selectedEnquiry, setSelectedEnquiry] = useState<any | null>(null);
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());

  useEffect(() => {
    if (!selectedEnquiry) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSelectedEnquiry(null);
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [selectedEnquiry]);

  const filterNow = new Date();
  const filtered = enquiries.filter((e) => {
    const q = search.trim().toLowerCase();
    const matchesSearch =
      !q ||
      (e.enquiryNumber && e.enquiryNumber.toLowerCase().includes(q)) ||
      (e.fullName && e.fullName.toLowerCase().includes(q)) ||
      (e.email && e.email.toLowerCase().includes(q)) ||
      (e.phone && e.phone.toLowerCase().includes(q)) ||
      (e.sourceForm && e.sourceForm.toLowerCase().includes(q)) ||
      (e.message && e.message.toLowerCase().includes(q));

    const matchesStatus = statusFilter === 'all' || e.status === statusFilter;
    const matchesFormTab = formTypeTab === 'all' ||
      (formTypeTab === 'legacy' ? !enquiryFormKey(e.sourceForm) : enquiryFormKey(e.sourceForm) === formTypeTab);
    const matchesDate = isWithinDateFilter(e.createdAt || e.created_at, dateFilter, filterNow);
    return matchesSearch && matchesStatus && matchesFormTab && matchesDate;
  });

  const downloadCsv = () => {
    const columns = [
      'Submitted At', 'Reference', 'Form', 'Name', 'Email', 'Phone', 'WhatsApp',
      'City', 'Province', 'Package / Details', 'Departure', 'Adults', 'Children',
      'Infants', 'Occupancy', 'Status', 'Message',
    ];
    const parsedMessages = filtered.map(item => parseMessageFields(item.message));
    const existingColumns = new Set(columns.map(normalizeMessageField));
    const dynamicColumns = new Map<string, string>();
    for (const fields of parsedMessages) {
      for (const [key, field] of fields) {
        if (!existingColumns.has(key) && !dynamicColumns.has(key)) {
          dynamicColumns.set(key, field.label);
        }
      }
    }
    const extraColumns = [...dynamicColumns.entries()]
      .sort(([, first], [, second]) => first.localeCompare(second))
      .map(([key, label]) => ({ key, label }));
    const rows = filtered.map((item, index) => {
      const createdAt = item.createdAt || item.created_at;
      const date = createdAt ? new Date(createdAt) : null;
      const values = [
        date && !Number.isNaN(date.getTime()) ? date.toLocaleString('en-GB') : '',
        item.enquiryNumber || `QT-${item.id}`,
        enquiryFormLabel(item.sourceForm),
        item.fullName,
        item.email,
        item.phone,
        item.whatsapp,
        item.city,
        item.province,
        item.preferredPackageType || item.type,
        item.departureMonth,
        item.adults,
        item.children,
        item.infants,
        item.occupancy,
        item.status,
        item.message,
        ...extraColumns.map(({ key }) => parsedMessages[index].get(key)?.value || ''),
      ];
      return values.map(csvCell).join(',');
    });
    const headers = [...columns, ...extraColumns.map(({ label }) => label)];
    const blob = new Blob(['\uFEFF', [headers.map(csvCell).join(','), ...rows].join('\r\n')], {
      type: 'text/csv;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    const formName = formTypeTab === 'all'
      ? 'all-forms'
      : formTypeTab === 'legacy'
        ? 'legacy-forms'
        : formTypeTab;
    link.href = url;
    link.download = `form-queries-${formName}-${dateFilter}.csv`;
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const newCount = enquiries.filter((e) => e.status === 'new').length;
  const enquiryDays = chartDays(14);
  const enquiryCharts = [
    { name: 'Matching enquiries', values: dailySeries(filtered, enquiryDays.keys, item => item.createdAt || item.created_at) },
    { name: 'New / unprocessed', values: dailySeries(filtered, enquiryDays.keys, item => item.createdAt || item.created_at, item => item.status === 'new') },
    { name: 'Other statuses', values: dailySeries(filtered, enquiryDays.keys, item => item.createdAt || item.created_at, item => item.status !== 'new') },
  ];

  const handleStatusChange = async (id: number, newStatus: string) => {
    try {
      await updateEnquiryStatus(id, newStatus as any);
      setEnquiries((prev) => prev.map((e) => (e.id === id ? { ...e, status: newStatus } : e)));
    } catch { setRefreshError('Status update failed. Try again.'); return; }
    setSaveMsg('Enquiry status updated!');
    setTimeout(() => setSaveMsg(null), 2500);
  };

  const handleDelete = (id: number, refNum: string) => {
    if (!allowDelete) return;
    setConfirmConfig({
      icon: <Trash2 className="w-4 h-4 text-red" />,
      title: `Delete Query ${refNum}?`,
      message: `Are you sure you want to delete form query "${refNum}"? It will be moved to deleted records and hidden from this list.`,
      confirmText: 'Yes, Delete Query',
      cancelText: 'Cancel',
      variant: 'danger',
      onConfirm: async () => {
        const res = await deleteEnquiryAction(id);
        if (res.success) {
          setEnquiries((prev) => prev.filter((e) => e.id !== id));
          setSaveMsg('Query deleted.');
          setTimeout(() => setSaveMsg(null), 2500);
        } else {
          alert(res.error || 'Failed to delete query.');
        }
      },
    });
  };

  const toggleSelected = (id: number) => {
    setSelectedIds((previous) => {
      const next = new Set(previous);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const filteredIds = filtered.map((item) => item.id);
  const allFilteredSelected = filteredIds.length > 0 && filteredIds.every((id) => selectedIds.has(id));

  const toggleFiltered = () => {
    setSelectedIds((previous) => {
      const next = new Set(previous);
      if (allFilteredSelected) {
        filteredIds.forEach((id) => next.delete(id));
      } else {
        filteredIds.forEach((id) => next.add(id));
      }
      return next;
    });
  };

  const handleBulkDelete = () => {
    if (!allowDelete || selectedIds.size === 0) return;
    const ids = [...selectedIds];
    setConfirmConfig({
      icon: <Trash2 className="w-4 h-4 text-red" />,
      title: `Delete ${ids.length} selected quer${ids.length === 1 ? 'y' : 'ies'}?`,
      message: `Are you sure you want to delete ${ids.length} selected form quer${ids.length === 1 ? 'y' : 'ies'}? They will be hidden and retained as soft-deleted records.`,
      confirmText: `Delete ${ids.length} Quer${ids.length === 1 ? 'y' : 'ies'}`,
      cancelText: 'Cancel',
      variant: 'danger',
      onConfirm: async () => {
        const res = await bulkDeleteEnquiryAction(ids);
        if (res.success) {
          setEnquiries((previous) => previous.filter((item) => !ids.includes(item.id)));
          setSelectedIds(new Set());
          setSaveMsg(`${res.deleted} quer${res.deleted === 1 ? 'y' : 'ies'} deleted.`);
          setTimeout(() => setSaveMsg(null), 2500);
        } else {
          alert(res.error || 'Failed to delete selected queries.');
        }
      },
    });
  };

  return (
    <div className="flex flex-col gap-6">
      {refreshError && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-800">{refreshError}</p>}
      {/* Header */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 border-b border-slate-200/60 pb-4">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900 m-0">Forms Queries</h1>
          <p className="text-xs text-gray-500 mt-1 mb-0">
            Manage, track, and process all incoming website form submissions across dedicated database tables
          </p>
        </div>
        <div className="flex items-center gap-3">
          {saveMsg && <span className="text-xs font-bold text-primary animate-in fade-in">{saveMsg}</span>}
          <span className="text-xs font-bold bg-amber-50 text-amber-900 border border-amber-200 px-3.5 py-1.5 rounded-full shadow-2xs">
            🔥 {newCount} New Queries
          </span>
        </div>
      </div>

      {/* Form Tabs Bar */}
      <div className="flex flex-wrap items-center gap-2 pb-2 border-b border-slate-100" aria-label="Filter enquiries by form">
        {[
          { key: 'all', label: 'All Forms', count: enquiries.length },
          ...ENQUIRY_FORM_CATALOG.map(form => ({
            key: form.key, label: form.label,
            count: enquiries.filter(item => enquiryFormKey(item.sourceForm) === form.key).length,
          })),
          { key: 'legacy', label: 'Legacy / Unidentified', count: enquiries.filter(item => !enquiryFormKey(item.sourceForm)).length },
        ].map((tab) => (
          <button
            key={tab.key}
            type="button"
            onClick={() => setFormTypeTab(tab.key)}
            aria-pressed={formTypeTab === tab.key}
            className={`px-3 py-2 rounded-full text-xs font-extrabold transition-all border cursor-pointer whitespace-normal text-left ${formTypeTab === tab.key
              ? 'bg-primary text-white border-primary shadow-md'
              : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
              }`}
          >
            {tab.label} <span className="opacity-70">({tab.count})</span>
          </button>
        ))}
      </div>

      {/* Filter & Search Bar */}
      <div className="flex flex-col sm:flex-row items-center justify-between gap-4 bg-white p-4 rounded-3xl border border-slate-100 shadow-2xs">
        <div className="relative flex-1 w-full max-w-md">
          <Search className="w-4 h-4 text-gray-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            placeholder="Search by ref ID, name, email, or phone..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full pl-10 pr-4 py-2 border border-slate-200 rounded-xl text-xs outline-none focus:border-primary"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
          <Filter className="w-4 h-4 text-gray-500" />
          <select
            aria-label="Filter enquiries by date"
            value={dateFilter}
            onChange={(e) => setDateFilter(e.target.value as EnquiryDateFilter)}
            className="px-3 py-2 border border-slate-200 rounded-xl text-xs bg-white text-slate-700 font-bold outline-none cursor-pointer"
          >
            <option value="all">All time</option>
            <option value="today">Today</option>
            <option value="weekly">This week</option>
            <option value="monthly">This month</option>
            <option value="yearly">This year</option>
          </select>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="px-3 py-2 border border-slate-200 rounded-xl text-xs bg-white text-slate-700 font-bold outline-none cursor-pointer"
          >
            <option value="all">All Statuses</option>
            <option value="new">● New Queries</option>
            <option value="contacted">● Contacted</option>
                          <option value="qualified">● Qualified</option>
                          <option value="followup_required">● Follow-up Required</option>
            <option value="quotation_sent">● Quotation Sent</option>
            <option value="booked">● Booked</option>
            <option value="closed">● Closed</option>
            <option value="spam">● Spam</option>
          </select>
          <button
            type="button"
            onClick={downloadCsv}
            disabled={filtered.length === 0}
            title="Download matching enquiries as an Excel-compatible CSV"
            className="inline-flex shrink-0 items-center gap-2 rounded-xl bg-primary px-3 py-2 text-xs font-extrabold text-white transition-colors hover:bg-primary/90 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Download className="h-4 w-4" />
            Download CSV
          </button>
        </div>
      </div>

      <WaveAnalyticsChart
        title="Form enquiry volume"
        description="Daily submitted enquiries over the last 14 UTC days, based on stored creation timestamps. Form, search and status filters update these counts."
        labels={enquiryDays.labels}
        series={enquiryCharts}
      />

      {/* Table Card */}
      <div className="bg-white rounded-3xl border border-slate-100 shadow-2xs overflow-hidden">
        {selectedIds.size > 0 && allowDelete && (
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-red-100 bg-red-50 px-4 py-3">
            <span className="text-xs font-bold text-red-800">{selectedIds.size} quer{selectedIds.size === 1 ? 'y' : 'ies'} selected</span>
            <div className="flex items-center gap-2">
              <button type="button" onClick={() => setSelectedIds(new Set())} className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-700">Clear selection</button>
              <button type="button" onClick={handleBulkDelete} className="inline-flex items-center gap-1.5 rounded-lg bg-red px-3 py-2 text-xs font-bold text-white"><Trash2 className="h-3.5 w-3.5" />Delete selected</button>
            </div>
          </div>
        )}
        <div className="min-w-0">
          <table className="hidden lg:table w-full table-fixed text-left text-xs border-collapse break-words">
            <thead>
              <tr className="bg-slate-900 text-slate-300 font-extrabold text-[10px] uppercase tracking-wider">
                {allowDelete && (
                  <th className="w-12 py-3 px-3 text-center">
                    <input
                      type="checkbox"
                      checked={allFilteredSelected}
                      onChange={toggleFiltered}
                      aria-label={allFilteredSelected ? 'Deselect all matching queries' : 'Select all matching queries'}
                      className="h-4 w-4 cursor-pointer accent-red"
                    />
                  </th>
                )}
                <th className="py-3 px-4">Ref ID</th>
                <th className="py-3 px-4">Form Tag</th>
                <th className="py-3 px-4">Pilgrim Name</th>
                <th className="py-3 px-4">Contact Info</th>
                <th className="py-3 px-4">Package / Details</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={allowDelete ? 8 : 7} className="py-12 text-center text-gray-500 text-xs">
                    No form queries found matching filter criteria.
                  </td>
                </tr>
              ) : (
                filtered.map((item) => {
                  const tagInfo = FORM_TAG_CONFIG[item.type] || {
                    label: item.type || 'Form Query',
                    bg: 'bg-slate-100',
                    text: 'text-slate-700',
                    border: 'border-slate-200',
                  };
                  return (
                    <tr key={item.id} className="hover:bg-slate-50/60 transition-colors">
                      {allowDelete && (
                        <td className="py-3.5 px-3 text-center">
                          <input
                            type="checkbox"
                            checked={selectedIds.has(item.id)}
                            onChange={() => toggleSelected(item.id)}
                            aria-label={`Select enquiry ${item.enquiryNumber || `QT-${item.id}`}`}
                            className="h-4 w-4 cursor-pointer accent-red"
                          />
                        </td>
                      )}
                      <td className="py-3.5 px-4 font-mono font-extrabold text-amber-600 text-xs">
                        {item.enquiryNumber || `QT-${item.id}`}
                      </td>
                      <td className="py-3.5 px-2 break-words">
                        <span
                          className={`text-[10px] font-extrabold px-2.5 py-1 rounded-full uppercase tracking-wider border ${tagInfo.bg} ${tagInfo.text} ${tagInfo.border}`}
                        >
                          ● {enquiryFormLabel(item.sourceForm)}
                        </span>
                      </td>
                      <td className="py-3.5 px-4">
                        <div className="font-bold text-slate-900">{item.fullName}</div>
                        <div className="text-[10px] text-gray-500">
                          {item.city || 'UK'} {item.province}
                        </div>
                      </td>
                      <td className="py-3.5 px-4">
                        <div className="font-semibold text-slate-800">{item.phone}</div>
                        <div className="text-[10px] break-all text-gray-500">{item.email}</div>
                      </td>
                      <td className="py-3.5 px-4 font-extrabold text-primary">
                        {item.preferredPackageType || item.type}
                      </td>
                      <td className="py-3.5 px-4">
                        <select
                          value={item.status || 'new'}
                          onChange={(e) => handleStatusChange(item.id, e.target.value)}
                          className={`px-3 py-1 rounded-full text-[10px] font-extrabold outline-none cursor-pointer border ${item.status === 'new'
                            ? 'bg-amber-50 text-amber-900 border-amber-200'
                            : item.status === 'booked'
                              ? 'bg-emerald-50 text-emerald-900 border-emerald-200'
                              : 'bg-slate-100 text-slate-700 border-slate-200'
                            }`}
                        >
                          <option value="new">● New</option>
                          <option value="contacted">● Contacted</option>
                          <option value="qualified">● Qualified</option>
                          <option value="followup_required">● Follow-up Required</option>
                          <option value="quotation_sent">● Quote Sent</option>
                          <option value="booked">● Booked</option>
                          <option value="closed">● Closed</option>
                          <option value="spam">● Spam</option>
                        </select>
                      </td>
                      <td className="py-3.5 px-4 text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => setSelectedEnquiry(item)}
                            title="View submitted enquiry and sent email"
                            className="inline-flex h-7 items-center gap-1 rounded-full border border-sky-200 bg-sky-50 px-2.5 text-[10px] font-extrabold text-sky-700 hover:bg-sky-600 hover:text-white transition-all cursor-pointer"
                          >
                            <Eye className="w-3.5 h-3.5" /> View
                          </button>
                          {allowDelete && <button
                            type="button"
                            onClick={() => handleDelete(item.id, item.enquiryNumber || `QT-${item.id}`)}
                            title="Delete Query"
                            className="w-7 h-7 rounded-full bg-red-50 hover:bg-red text-red hover:text-white flex items-center justify-center border-none cursor-pointer transition-all"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
          <div className="lg:hidden divide-y divide-slate-100">
            {filtered.length === 0 && <p className="p-5 text-xs text-gray-500">No form queries found.</p>}
            {filtered.map(item => <article key={item.id} className="p-4 space-y-2 text-xs min-w-0 break-words">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="flex items-start gap-2">
                  {allowDelete && (
                    <input
                      type="checkbox"
                      checked={selectedIds.has(item.id)}
                      onChange={() => toggleSelected(item.id)}
                      aria-label={`Select enquiry ${item.enquiryNumber || `QT-${item.id}`}`}
                      className="mt-1 h-4 w-4 cursor-pointer accent-red"
                    />
                  )}
                  <div><strong className="block text-slate-900">{item.fullName}</strong><span className="font-mono text-amber-700">{item.enquiryNumber}</span></div>
                </div>
                <span className="rounded-full bg-slate-100 px-2 py-1 font-semibold text-slate-700">{enquiryFormLabel(item.sourceForm)}</span>
              </div>
              <p className="break-all text-slate-600">{item.email} · {item.phone}</p>
              <p className="text-slate-600">{item.preferredPackageType || 'No package provided'}</p>
              <div className="flex flex-wrap items-center gap-2">
                <select aria-label={`Status for ${item.enquiryNumber}`} value={item.status || 'new'} onChange={e => void handleStatusChange(item.id, e.target.value)} className="min-w-0 rounded-lg border border-slate-200 bg-white p-2">
                  {['new','contacted','qualified','quotation_sent','followup_required','booked','closed','spam'].map(status => <option key={status} value={status}>{status.replace(/_/g, ' ')}</option>)}
                </select>
                <button type="button" onClick={() => setSelectedEnquiry(item)} className="rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 font-bold text-blue-800">View</button>
                {allowDelete && <button type="button" onClick={() => handleDelete(item.id, item.enquiryNumber)} className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 font-bold text-red-800">Delete</button>}
              </div>
            </article>)}
          </div>
        </div>
      </div>

      {selectedEnquiry && (
        <ModalPortal>
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Enquiry details"
            className="fixed inset-0 z-[99999] flex items-center justify-center bg-slate-950/70 p-3 sm:p-5 backdrop-blur-xs animate-in fade-in duration-150"
            onClick={() => setSelectedEnquiry(null)}
          >
            <div className="flex max-h-[92vh] w-full max-w-6xl flex-col overflow-hidden rounded-3xl bg-white shadow-2xl" onClick={(event) => event.stopPropagation()}>
              <div className="flex items-start justify-between gap-4 border-b border-slate-200 px-5 py-4">
                <div>
                  <div className="flex items-center gap-2">
                    <Mail className="h-5 w-5 text-primary" />
                    <h2 className="m-0 text-lg font-extrabold text-slate-900">Enquiry &amp; Sent Email</h2>
                  </div>
                  <p className="mt-1 mb-0 text-xs text-gray-500">{selectedEnquiry.enquiryNumber} · {selectedEnquiry.sourceForm || 'Form source not recorded'}</p>
                </div>
                <button type="button" onClick={() => setSelectedEnquiry(null)} className="flex h-8 w-8 items-center justify-center rounded-full border border-slate-200 text-white bg-red hover:bg-red-700 cursor-pointer" title="Close">
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="grid min-h-0 flex-1 grid-cols-1 overflow-hidden lg:grid-cols-[340px_minmax(0,1fr)]">
                <div className="overflow-y-auto border-b border-slate-200 bg-slate-50 p-5 lg:border-b-0 lg:border-r">
                  <h3 className="mb-3 text-xs font-black uppercase tracking-wider text-slate-700">Submission</h3>
                  <div className="space-y-2 text-xs">
                    {[
                      ['Name', selectedEnquiry.fullName],
                      ['Email', selectedEnquiry.email],
                      ['Phone', selectedEnquiry.phone],
                      ['Package / Details', selectedEnquiry.preferredPackageType],
                      ['Travel / Departure', selectedEnquiry.departureMonth],
                      ['Adults / Passengers', selectedEnquiry.adults],
                      ['Children', selectedEnquiry.children],
                      ['Infants', selectedEnquiry.infants],
                      ['Message', selectedEnquiry.message],
                    ].filter(([, value]) => value !== null && value !== undefined && String(value).trim() !== '').map(([label, value]) => (
                      <div key={String(label)} className="rounded-xl border border-slate-200 bg-white p-3">
                        <div className="text-[9px] font-black uppercase tracking-wider text-gray-500">{label}</div>
                        <div className="mt-1 whitespace-pre-wrap break-words font-semibold text-slate-800">{String(value)}</div>
                      </div>
                    ))}
                  </div>

                  <h3 className="mb-3 mt-5 text-xs font-black uppercase tracking-wider text-slate-700">Email Routing</h3>
                  <div className="space-y-2 text-xs">
                    {[
                      ['To', selectedEnquiry.emailTo || 'Not recorded'],
                      ['CC', selectedEnquiry.emailCc || 'None'],
                      ['BCC', selectedEnquiry.emailBcc || 'None'],
                      ['Subject', selectedEnquiry.emailSubject || 'Not recorded'],
                      ['Delivery', selectedEnquiry.emailDeliveryStatus || 'Unknown'],
                    ].map(([label, value]) => (
                      <div key={String(label)} className="rounded-xl border border-slate-200 bg-white p-3">
                        <div className="text-[9px] font-black uppercase tracking-wider text-gray-500">{label}</div>
                        <div className="mt-1 break-words font-semibold text-slate-800">{String(value)}</div>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="flex min-h-[520px] flex-col bg-white p-4">
                  <div className="mb-2 text-xs font-black uppercase tracking-wider text-slate-700">Exact Admin Email Preview</div>
                  {selectedEnquiry.emailHtml ? (
                    <iframe
                      title={`Email preview ${selectedEnquiry.enquiryNumber}`}
                      srcDoc={selectedEnquiry.emailHtml}
                      sandbox=""
                      className="min-h-[500px] flex-1 rounded-2xl border border-slate-200 bg-white"
                    />
                  ) : (
                    <div className="flex min-h-[500px] flex-1 items-center justify-center rounded-2xl border border-dashed border-slate-300 bg-slate-50 p-8 text-center text-sm text-gray-500">
                      No email snapshot is stored for this enquiry. Records created before email snapshot storage cannot be reconstructed exactly. After applying the latest database migration, every new submission stores the exact prepared admin email before SMTP delivery is attempted.
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        </ModalPortal>
      )}

      <ConfirmModal config={confirmConfig} onClose={() => setConfirmConfig(null)} />
    </div>
  );
}
