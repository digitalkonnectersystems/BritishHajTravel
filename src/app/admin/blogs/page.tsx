'use client';

import { useEffect, useState } from 'react';
import AdminLayout from '@/components/admin/AdminLayout';
import Link from 'next/link';
import Image from 'next/image';
import { getBlogsList, deleteBlogAction, duplicateBlogAction, saveBlogAction, slugifyBlogTitle, toggleBlogPublicationAction, updateBlogOrderAction } from '@/actions/blogActions';
import { uploadFile } from '@/lib/uploadClient';
import ConfirmModal, { ConfirmModalConfig } from '@/components/ui/ConfirmModal';
import GlassNotificationModal from '@/components/ui/GlassNotificationModal';
import SeoCenterModal from '@/components/admin/SeoCenterModal';
import { Trash2, Pencil, Sliders, Upload, Plus, X, GripVertical, Star, Copy, Eye, EyeOff, Expand } from 'lucide-react';
import CategoryDropdown from '@/components/admin/CategoryDropdown';
import { getBlogFeaturedImage } from '@/lib/blogImages';

export default function AdminBlogsPage() {
  const [blogs, setBlogs] = useState<any[]>([]);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [dateSort, setDateSort] = useState<'featured' | 'newest' | 'oldest'>('featured');
  const [confirmConfig, setConfirmConfig] = useState<ConfirmModalConfig | null>(null);
  const [deletingId, setDeletingId] = useState<number | null>(null);
  const [seoModalOpen, setSeoModalOpen] = useState(false);
  const [selectedSeoBlog, setSelectedSeoBlog] = useState<any>(null);
  const [draggedIndex, setDraggedIndex] = useState<number | null>(null);
  const [resizingImages, setResizingImages] = useState(false);
  const [resizeProgress, setResizeProgress] = useState('');
  const [notification, setNotification] = useState<{ isOpen: boolean; type: 'success' | 'error' | 'warning' | 'info'; title: string; message: string }>({ isOpen: false, type: 'success', title: '', message: '' });

  const notify = (title: string, message: string, type: 'success' | 'error' | 'warning' | 'info' = 'success') =>
    setNotification({ isOpen: true, type, title, message });

  useEffect(() => {
    getBlogsList().then((res) => { if (Array.isArray(res)) setBlogs(res); });
  }, []);

  const handleDragStart = (e: React.DragEvent, index: number) => {
    setDraggedIndex(index);
    e.dataTransfer.effectAllowed = 'move';
  };

  const handleDragOver = (e: React.DragEvent, index: number) => {
    e.preventDefault();
    if (draggedIndex === null || draggedIndex === index) return;
    const updated = [...blogs];
    const item = updated.splice(draggedIndex, 1)[0];
    updated.splice(index, 0, item);
    setDraggedIndex(index);
    setBlogs(updated);
  };

  const handleDragEnd = async () => {
    setDraggedIndex(null);
    const orderedIds = blogs.map((b) => b.id);
    await updateBlogOrderAction(orderedIds);
  };

  const handleDelete = (id: number, title: string) => {
    setConfirmConfig({
      icon: <Trash2 className="w-3 h-3 text-red" />,
      title: 'Delete Blog Post',
      message: `Permanently delete "${title}"? This cannot be undone.`,
      confirmText: 'Delete Blog',
      cancelText: 'Cancel',
      variant: 'danger',
      onConfirm: async () => {
        setDeletingId(id);
        const res = await deleteBlogAction(id);
        if (res.success) {
          setBlogs((prev) => prev.filter((b) => b.id !== id));
        } else {
          notify('Delete Failed', res.error || 'Failed to delete blog post.', 'error');
        }
        setDeletingId(null);
      },
    });
  };

  const handleTogglePublication = async (blog: { id: number; title: string; isPublished: boolean }) => {
    const isPublished = !blog.isPublished;
    const res = await toggleBlogPublicationAction(blog.id, isPublished);
    if (!res.success) {
      notify('Visibility Update Failed', res.error || 'Failed to update blog visibility.', 'error');
      return;
    }
    setBlogs((prev) => prev.map((item) => item.id === blog.id ? { ...item, isPublished } : item));
    notify(isPublished ? 'Blog Published' : 'Blog Hidden', `"${blog.title}" is ${isPublished ? 'visible' : 'hidden'} on the public website.`);
  };

  const handleDuplicate = async (blog: { id: number; title: string }) => {
    const res = await duplicateBlogAction(blog.id);
    if (!res.success || !res.blog) {
      notify('Duplicate Failed', res.error || 'Failed to duplicate blog post.', 'error');
      return;
    }
    setBlogs((prev) => [res.blog, ...prev]);
    notify('Blog Duplicated', `Created draft copy "${res.blog.title}".`);
  };

  const runBlogImageResize = async () => {
    setResizingImages(true);
    setResizeProgress('Preparing blog images...');
    let cursor = 0;
    let total = 0;
    let resized = 0;
    let skipped = 0;
    let failed = 0;
    let firstFailure = '';

    try {
      do {
        const response = await fetch('/api/admin/blogs/resize-images', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ cursor }),
        });
        const result = await response.json();
        if (!response.ok || !result.success) {
          throw new Error(result.error || 'Failed to resize blog images.');
        }

        const previousCursor = cursor;
        total = Number(result.total) || 0;
        cursor = Number(result.nextCursor);
        if (!Number.isInteger(cursor) || cursor < previousCursor) {
          throw new Error('The image resize response contained an invalid batch cursor.');
        }
        resized += Number(result.resized) || 0;
        skipped += Number(result.skipped) || 0;
        failed += Number(result.failed) || 0;
        firstFailure ||= result.failedDetails?.[0] || '';
        setResizeProgress(`Processed ${Math.min(cursor, total)} of ${total} blog images...`);

        if (!result.hasMore) break;
        if (cursor === previousCursor) throw new Error('Image resize stopped before all batches were processed.');
      } while (true);

      if (total === 0) {
        notify('No Blog Images', 'No featured blog images were found to resize.', 'info');
      } else {
        const message = `Resized ${resized} image(s). Skipped ${skipped} image(s) (remote, unavailable, or already sized). Failed ${failed}.${firstFailure ? ` First error: ${firstFailure}` : ''}`;
        notify(failed ? 'Resize Finished with Errors' : 'Blog Images Resized', message, failed ? 'warning' : 'success');
      }
    } catch (error) {
      notify('Blog Image Resize Failed', error instanceof Error ? error.message : 'Failed to resize blog images.', 'error');
    } finally {
      setResizingImages(false);
      setResizeProgress('');
    }
  };

  const confirmBlogImageResize = () => {
    setConfirmConfig({
      icon: <Expand className="w-4 h-4 text-amber-400" />,
      title: 'Resize Blog Images',
      message: 'This will overwrite each unique local blog featured image with a 1400 × 800 image that preserves the full original using padding. Image URLs and blog database references stay unchanged. A private backup of each original is kept; remote images are skipped. Any other page using the same image file will also show the resized image.',
      confirmText: 'Resize Images',
      cancelText: 'Cancel',
      variant: 'warning',
      onConfirm: runBlogImageResize,
    });
  };

  const filtered = blogs.filter((b) => {
    const q = search.trim().toLowerCase();
    const matchesSearch = !q || b.title?.toLowerCase().includes(q) || b.slug?.toLowerCase().includes(q);
    const bStatus = b.isPublished ? 'published' : 'draft';
    const matchesStatus = statusFilter === 'all' || bStatus === statusFilter;
    return matchesSearch && matchesStatus;
  });
  const visibleBlogs = dateSort === 'featured'
    ? filtered
    : [...filtered].sort((a, b) => {
      const dateA = new Date(a.publishedAt || a.createdAt || 0).getTime() || 0;
      const dateB = new Date(b.publishedAt || b.createdAt || 0).getTime() || 0;
      return dateSort === 'newest' ? dateB - dateA : dateA - dateB;
    });
  const canReorder = dateSort === 'featured' && !search.trim() && statusFilter === 'all';

  const formatDate = (d: any) => {
    if (!d) return '—';
    return new Date(d).toLocaleDateString('en-US', { month: 'long', day: '2-digit', year: 'numeric' });
  };

  return (
    <AdminLayout user={{ name: 'Admin User', role: 'Super Admin' }}>
      <div className="flex flex-col gap-6">

        {/* Header */}
        <div className="flex items-center justify-between flex-wrap gap-4">
          <div>
            <h1 className="text-2xl font-extrabold text-slate-900 m-0">Blog Posts</h1>
            <p className="text-xs text-soft-ink mt-0.5 mb-0">Sort by date or use Featured / manual order to reorder posts; the top post is featured on the live website.</p>
            {resizeProgress && <p role="status" className="text-xs text-primary mt-2 mb-0">{resizeProgress}</p>}
          </div>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={confirmBlogImageResize}
              disabled={resizingImages || blogs.length === 0}
              className="bg-amber-100 text-amber-900 px-4 py-2.5 rounded-xl font-bold text-xs inline-flex items-center gap-2 border border-amber-200 cursor-pointer hover:bg-amber-200 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <Expand className="w-4 h-4" />
              {resizingImages ? 'Resizing Images...' : 'Resize Blog Images'}
            </button>
            <Link
              href="/admin/blogs/edit"
              className="bg-primary text-white px-5 py-2.5 rounded-xl font-bold text-xs inline-flex items-center gap-2 shadow-lg border-none cursor-pointer hover:bg-white hover:text-primary transition-colors no-underline"
            >
              <Plus className="w-4 h-4" />
              Create New Blog
            </Link>
          </div>
        </div>

        {/* Filter Bar */}
        <div className="bg-white rounded-2xl p-5 border border-slate-100 flex flex-wrap items-center justify-between gap-4 shadow-xs">
          <input
            type="text"
            placeholder="Search by title or slug..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="flex-1 max-w-md px-4 py-2.5 border border-slate-200 rounded-xl text-xs outline-none"
          />
          <select
            aria-label="Sort blog posts by date"
            value={dateSort}
            onChange={(e) => {
              setDateSort(e.target.value as 'featured' | 'newest' | 'oldest');
              setDraggedIndex(null);
            }}
            className="px-3.5 py-2 rounded-xl border border-slate-200 text-xs bg-white outline-none"
          >
            <option value="featured">Featured / manual order</option>
            <option value="newest">Newest to oldest</option>
            <option value="oldest">Oldest to newest</option>
          </select>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="px-3.5 py-2 rounded-xl border border-slate-200 text-xs bg-white outline-none"
          >
            <option value="all">All Status</option>
            <option value="published">Published</option>
            <option value="draft">Draft</option>
          </select>
        </div>

        {/* Blog Table */}
        <div className="bg-white rounded-2xl border border-slate-100 overflow-hidden shadow-xs">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-gray-500 text-[11px] uppercase tracking-wider">
                <th className="py-3 px-3 w-10 text-center font-bold">⋮⋮</th>
                <th className="py-3 px-4 font-bold w-16">Thumb</th>
                <th className="py-3 px-4 font-bold">Title</th>
                <th className="py-3 px-4 font-bold">Category</th>
                <th className="py-3 px-4 font-bold">Status</th>
                <th className="py-3 px-4 font-bold">Published</th>
                <th className="py-3 px-4 font-bold text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {visibleBlogs.length === 0 && (
                <tr>
                  <td colSpan={7} className="py-12 text-center text-gray-500 text-xs">
                    {blogs.length === 0 ? 'No blog posts yet. Create your first one above.' : 'No results match your search.'}
                  </td>
                </tr>
              )}
              {visibleBlogs.map((b: any, idx: number) => {
                const isTopFeatured = idx === 0 && canReorder;
                return (
                  <tr
                    key={b.id}
                    draggable={canReorder}
                    onDragStart={canReorder ? (e) => handleDragStart(e, idx) : undefined}
                    onDragOver={canReorder ? (e) => handleDragOver(e, idx) : undefined}
                    onDragEnd={canReorder ? handleDragEnd : undefined}
                    className={`border-b transition-colors ${draggedIndex === idx
                      ? 'bg-emerald-50 border-emerald-300'
                      : isTopFeatured
                        ? 'bg-amber-50/70 border-amber-200 hover:bg-amber-100/60'
                        : 'border-slate-100 hover:bg-slate-50'
                      }`}
                  >
                    {/* Drag Handle */}
                    <td className={`py-3 px-3 text-center text-gray-500 select-none ${canReorder ? 'cursor-grab active:cursor-grabbing' : 'opacity-40'}`} title={canReorder ? "Drag to reorder" : "Switch to Featured / manual order with no filters to reorder"}>
                      <span className="text-sm font-bold opacity-60 hover:opacity-100">⋮⋮</span>
                    </td>

                    {/* Thumbnail */}
                    <td className="py-3 px-4">
                      <div
                        className={`w-12 h-10 rounded-lg overflow-hidden border bg-slate-100 ${isTopFeatured ? 'border-amber-400 ring-2 ring-amber-300/40' : 'border-slate-200'}`}
                        title={!b.featuredImage ? 'Default image displayed; featured_image remains NULL in the database' : undefined}
                      >
                        <img src={getBlogFeaturedImage(b.featuredImage)} alt={b.title} className="w-full h-full object-cover" />
                      </div>
                    </td>

                    {/* Title + Slug */}
                    <td className="py-3 px-4">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-bold text-slate-900 text-xs">{b.title}</span>
                        {isTopFeatured && (
                          <span className="inline-flex items-center gap-1 text-[10px] font-extrabold bg-[#DB9E30] text-white px-2.5 py-0.5 rounded-full uppercase tracking-wider shadow-xs">
                            <Star className="w-2.5 h-2.5 fill-current" />
                            Featured
                          </span>
                        )}
                      </div>
                      <div className="text-[10px] text-gray-500 font-mono mt-0.5">{b.slug ? `/${b.slug}` : 'No slug'}</div>
                    </td>

                    {/* Category */}
                    <td className="py-3 px-4">
                      <span className="text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 px-2.5 py-1 rounded-full whitespace-nowrap">
                        {b.category || 'Uncategorized'}
                      </span>
                    </td>

                    {/* Status */}
                    <td className="py-3 px-4">
                      <span className={`text-[10px] font-extrabold px-2.5 py-1 rounded-full whitespace-nowrap ${b.isPublished ? 'bg-emerald-50 text-primary border border-emerald-200' : 'bg-amber-50 text-amber-600 border border-amber-200'}`}>
                        {b.isPublished ? '• Published' : '• Draft'}
                      </span>
                    </td>

                    {/* Published Date */}
                    <td className="py-3 px-4 text-gray-500 text-[11px] whitespace-nowrap">
                      {formatDate(b.publishedAt || b.createdAt)}
                    </td>

                    {/* Actions */}
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex gap-2 items-center">
                        <button
                          type="button"
                          onClick={() => handleTogglePublication(b)}
                          aria-label={b.isPublished ? 'Hide blog from public website' : 'Show blog on public website'}
                          title={b.isPublished ? 'Hide blog from public website' : 'Show blog on public website'}
                          className="p-2 rounded-lg bg-slate-100 text-slate-600 hover:bg-slate-200"
                        >
                          {b.isPublished ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDuplicate(b)}
                          aria-label="Duplicate blog post"
                          title="Duplicate blog post"
                          className="p-2 rounded-lg bg-violet-50 text-violet-700 hover:bg-violet-100"
                        >
                          <Copy className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => { setSelectedSeoBlog(b); setSeoModalOpen(true); }}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-emerald-50 text-primary border border-emerald-300 hover:border-none text-[11px] font-extrabold hover:bg-primary hover:text-white transition-all cursor-pointer shadow-xs"
                        >
                          <span className="w-2 h-2 rounded-full bg-emerald-500" />
                          <Sliders className="w-3 h-3" />
                          <span>SEO</span>
                        </button>
                        <Link
                          href={`/admin/blogs/edit?id=${b.id}`}
                          className="flex gap-1 px-3 py-1.5 rounded-lg bg-blue-100 text-primary no-underline text-[11px] font-bold hover:bg-primary hover:text-white transition-colors"
                        >
                          <Pencil className="w-3 h-3" />
                        </Link>
                        <button
                          type="button"
                          onClick={() => handleDelete(b.id, b.title)}
                          disabled={deletingId === b.id}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-red-soft hover:bg-red hover:text-white text-red border border-red-200 text-[11px] font-bold cursor-pointer disabled:opacity-50"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      <ConfirmModal config={confirmConfig} onClose={() => setConfirmConfig(null)} />
      <GlassNotificationModal
        isOpen={notification.isOpen}
        type={notification.type}
        title={notification.title}
        message={notification.message}
        onClose={() => setNotification((p) => ({ ...p, isOpen: false }))}
      />
      <SeoCenterModal
        isOpen={seoModalOpen}
        onClose={() => { setSeoModalOpen(false); setSelectedSeoBlog(null); }}
        pageData={selectedSeoBlog ? { id: selectedSeoBlog.id, entityType: 'blog', title: selectedSeoBlog.title, slug: selectedSeoBlog.slug ? `/${selectedSeoBlog.slug}` : '', seoData: selectedSeoBlog.seoData } : null}
        onSaveSuccess={async () => { const updated = await getBlogsList(); setBlogs(updated); }}
      />
    </AdminLayout>
  );
}
