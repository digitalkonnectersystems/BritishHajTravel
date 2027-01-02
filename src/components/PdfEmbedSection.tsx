"use client";

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Download,
  ExternalLink,
  FileText,
  Loader2,
  Maximize2,
  Minimize2,
  PanelLeft,
  Printer,
  RotateCcw,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type { PDFDocumentProxy, RenderTask } from 'pdfjs-dist';

export interface PdfEmbedData {
  subheading?: string;
  title?: string;
  alignment?: 'left' | 'center';
  sourceType?: 'media' | 'url';
  mediaUrl?: string;
  mediaName?: string;
  externalUrl?: string;
  heightPx?: number;
  container?: 'contained' | 'full';
}

function normalizeSafePdfUrl(raw: string | undefined): string {
  const value = typeof raw === 'string' ? raw.trim() : '';
  if (!value) return '';
  if (value.startsWith('/') && !value.startsWith('//')) return value;
  try {
    const parsed = new URL(value);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
  } catch {
    return '';
  }
  return '';
}

function ThumbnailCanvas({
  pdfDoc,
  pageNumber,
  active,
  onClick,
}: {
  pdfDoc: PDFDocumentProxy;
  pageNumber: number;
  active: boolean;
  onClick: () => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    let cancelled = false;
    let renderTask: RenderTask | null = null;

    async function renderThumb() {
      try {
        const page = await pdfDoc.getPage(pageNumber);
        if (cancelled) return;
        const canvas = canvasRef.current;
        if (!canvas) return;

        const baseViewport = page.getViewport({ scale: 1 });
        const targetWidth = 132;
        const scale = targetWidth / baseViewport.width;
        const viewport = page.getViewport({ scale });
        const dpr = Math.min(window.devicePixelRatio || 1, 2);

        canvas.width = Math.floor(viewport.width * dpr);
        canvas.height = Math.floor(viewport.height * dpr);
        canvas.style.width = `${Math.floor(viewport.width)}px`;
        canvas.style.height = `${Math.floor(viewport.height)}px`;

        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

        renderTask = page.render({ canvasContext: ctx, viewport, canvas });
        await renderTask.promise;
      } catch {
        // Ignore cancelled thumbnail renders
      }
    }

    void renderThumb();
    return () => {
      cancelled = true;
      renderTask?.cancel();
    };
  }, [pdfDoc, pageNumber]);

  return (
    <button
      type="button"
      onClick={onClick}
      className={`group flex flex-col items-center gap-1.5 w-full p-2 rounded-xl border transition-all cursor-pointer bg-white ${
        active
          ? 'border-primary ring-2 ring-primary/20 shadow-xs'
          : 'border-slate-200 hover:border-slate-300'
      }`}
    >
      <canvas
        ref={canvasRef}
        className="block rounded border border-slate-100 bg-white max-w-full h-auto"
      />
      <span
        className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
          active ? 'bg-primary text-white' : 'bg-slate-100 text-slate-600'
        }`}
      >
        Page {pageNumber}
      </span>
    </button>
  );
}

export default function PdfEmbedSection({ data }: { data?: PdfEmbedData }) {
  const wrapperRef = useRef<HTMLDivElement>(null);
  const viewportRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const renderTaskRef = useRef<RenderTask | null>(null);

  const [pdfDoc, setPdfDoc] = useState<PDFDocumentProxy | null>(null);
  const [numPages, setNumPages] = useState(0);
  const [pageNumber, setPageNumber] = useState(1);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [zoom, setZoom] = useState<number | 'auto'>('auto');
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [viewportWidth, setViewportWidth] = useState(0);
  const [viewportHeight, setViewportHeight] = useState(0);

  const sourceType = data?.sourceType === 'url' ? 'url' : 'media';
  const rawActiveUrl = sourceType === 'url' ? data?.externalUrl : data?.mediaUrl;
  const pdfUrl = normalizeSafePdfUrl(rawActiveUrl);

  const alignment = data?.alignment === 'center' ? 'center' : 'left';
  const containerClass =
    data?.container === 'full' ? 'w-full px-4 sm:px-6' : 'max-w-[1360px] px-4 mx-auto';
  const height = Number.isFinite(Number(data?.heightPx))
    ? Math.min(1600, Math.max(300, Math.round(Number(data?.heightPx))))
    : 700;

  const displayName =
    sourceType === 'media' && data?.mediaName?.trim()
      ? data.mediaName.trim()
      : data?.title?.trim() || 'PDF Document';

  // Load PDF document via pdfjs-dist (client-only dynamic import)
  useEffect(() => {
    if (!pdfUrl) return;
    let cancelled = false;
    let loadingTask: { promise: Promise<PDFDocumentProxy>; destroy: () => Promise<void> } | null = null;

    async function loadPdf() {
      setLoading(true);
      setError(null);
      setPdfDoc(null);
      setNumPages(0);
      setPageNumber(1);

      try {
        const pdfjsLib = await import('pdfjs-dist');
        // Use the dedicated API route so Content-Type is guaranteed to be
        // text/javascript on every host (even when .mjs is unmapped).
        pdfjsLib.GlobalWorkerOptions.workerSrc = '/api/pdf-worker';

        const cleanUrl = pdfUrl.split('#')[0];
        let fetchUrl = cleanUrl;
        if (/^https?:\/\//i.test(cleanUrl)) {
          try {
            const parsed = new URL(cleanUrl);
            if (parsed.origin !== window.location.origin) {
              fetchUrl = `/api/pdf-proxy?url=${encodeURIComponent(cleanUrl)}`;
            }
          } catch {
            // Keep cleanUrl
          }
        }

        loadingTask = pdfjsLib.getDocument({ url: fetchUrl });
        const doc = await loadingTask.promise;

        if (cancelled) {
          await loadingTask.destroy();
          return;
        }
        setPdfDoc(doc);
        setNumPages(doc.numPages);
      } catch (err) {
        if (!cancelled) {
          console.error('[PdfEmbedSection] Failed to load PDF:', err);
          const detail = err instanceof Error ? err.message : String(err);
          setError(`Unable to load inline PDF preview (${detail}). You can still open or download the file below.`);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    void loadPdf();
    return () => {
      cancelled = true;
      renderTaskRef.current?.cancel();
      if (loadingTask) {
        void loadingTask.destroy();
      }
    };
  }, [pdfUrl]);

  // Observe right-pane size so toggling the sidebar or resizing always refits cleanly
  useEffect(() => {
    const el = viewportRef.current;
    if (!el) return;

    const updateSize = () => {
      setViewportWidth(el.clientWidth);
      setViewportHeight(el.clientHeight);
    };

    updateSize();
    const observer = new ResizeObserver(updateSize);
    observer.observe(el);
    return () => observer.disconnect();
  }, [pdfUrl]);

  // Sync fullscreen state on Escape
  useEffect(() => {
    const handleFsChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', handleFsChange);
    return () => document.removeEventListener('fullscreenchange', handleFsChange);
  }, []);

  // Render active page on canvas sized to fit the right pane cleanly
  const renderPage = useCallback(async () => {
    if (!pdfDoc || !canvasRef.current || viewportWidth <= 0) return;

    renderTaskRef.current?.cancel();

    try {
      const page = await pdfDoc.getPage(pageNumber);
      const canvas = canvasRef.current;
      if (!canvas) return;

      const baseViewport = page.getViewport({ scale: 1 });
      const padX = 32;
      const padY = 32;
      const availW = Math.max(180, viewportWidth - padX);
      const availH = Math.max(180, (viewportHeight || height) - padY);

      let targetScale: number;
      if (zoom === 'auto') {
        const fitWidth = availW / baseViewport.width;
        const fitHeight = availH / baseViewport.height;
        targetScale = Math.min(fitWidth, fitHeight);
      } else {
        targetScale = (availW / baseViewport.width) * (zoom / 100);
      }

      const safeScale = Math.max(0.2, Math.min(4, targetScale));
      const viewport = page.getViewport({ scale: safeScale });
      const dpr = Math.min(window.devicePixelRatio || 1, 2);

      canvas.width = Math.floor(viewport.width * dpr);
      canvas.height = Math.floor(viewport.height * dpr);
      canvas.style.width = `${Math.floor(viewport.width)}px`;
      canvas.style.height = `${Math.floor(viewport.height)}px`;

      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      const task = page.render({ canvasContext: ctx, viewport, canvas });
      renderTaskRef.current = task;
      await task.promise;
    } catch (err) {
      if ((err as { name?: string })?.name !== 'RenderingCancelledException') {
        console.error('[PdfEmbedSection] Render error:', err);
      }
    }
  }, [pdfDoc, pageNumber, viewportWidth, viewportHeight, height, zoom]);

  useEffect(() => {
    void renderPage();
  }, [renderPage]);

  if (!pdfUrl) return null;

  const handleZoomOut = () => setZoom((prev) => Math.max(50, (prev === 'auto' ? 100 : prev) - 25));
  const handleZoomIn = () => setZoom((prev) => Math.min(200, (prev === 'auto' ? 100 : prev) + 25));
  const handleResetAuto = () => setZoom('auto');

  const handlePrevPage = () => setPageNumber((p) => Math.max(1, p - 1));
  const handleNextPage = () => setPageNumber((p) => Math.min(numPages || 1, p + 1));

  const handlePrint = () => {
    const win = window.open(pdfUrl, '_blank', 'noopener,noreferrer');
    if (win) {
      win.focus();
    }
  };

  const handleToggleFullscreen = async () => {
    const el = wrapperRef.current;
    if (!el) return;
    try {
      if (!document.fullscreenElement) {
        await el.requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch {
      setIsFullscreen(false);
    }
  };

  const numericZoom = zoom === 'auto' ? 100 : zoom;

  return (
    <section className="bht-pdf-embed bg-white py-8 md:py-12">
      <div className={containerClass}>
        {(data?.subheading || data?.title) && (
          <div className={`mb-4 ${alignment === 'center' ? 'text-center' : 'text-left'}`}>
            {data?.subheading && <p className="eyebrow">{data.subheading}</p>}
            {data?.title && (
              <h2 className="font-serif text-primary text-[clamp(1.75rem,3vw,2.75rem)] leading-tight">
                {data.title}
              </h2>
            )}
          </div>
        )}

        <div
          ref={wrapperRef}
          className="overflow-hidden rounded-2xl border border-slate-200 bg-slate-100 shadow-sm flex flex-col"
          style={isFullscreen ? { height: '100vh', borderRadius: 0 } : undefined}
        >
          {/* Cross-Browser Custom Topbar */}
          <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-slate-200 bg-white px-3.5 py-2.5 shrink-0">
            {/* Left: Sidebar toggle + filename */}
            <div className="flex min-w-0 items-center gap-2">
              <button
                type="button"
                onClick={() => setSidebarOpen((open) => !open)}
                title={sidebarOpen ? 'Hide pages sidebar' : 'Show pages sidebar'}
                aria-label={sidebarOpen ? 'Hide pages sidebar' : 'Show pages sidebar'}
                aria-pressed={sidebarOpen}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-bold transition-colors cursor-pointer shrink-0 ${
                  sidebarOpen
                    ? 'border-primary bg-primary text-white'
                    : 'border-slate-200 bg-slate-50 text-slate-700 hover:border-primary hover:text-primary'
                }`}
              >
                <PanelLeft className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Pages</span>
              </button>
              <FileText className="h-4 w-4 shrink-0 text-red" />
              <span className="truncate text-xs font-bold text-slate-700 max-w-[200px] sm:max-w-[280px]">
                {displayName}
              </span>
            </div>

            {/* Center/Right: Controls */}
            <div className="flex flex-wrap items-center gap-1.5">
              {/* Page Navigation */}
              {numPages > 0 && (
                <div className="inline-flex items-center rounded-lg border border-slate-200 bg-slate-50 overflow-hidden">
                  <button
                    type="button"
                    onClick={handlePrevPage}
                    disabled={pageNumber <= 1}
                    title="Previous page"
                    aria-label="Previous page"
                    className="p-1.5 text-slate-700 hover:bg-slate-200/70 disabled:opacity-40 cursor-pointer border-none bg-transparent"
                  >
                    <ChevronLeft className="h-3.5 w-3.5" />
                  </button>
                  <span className="px-2 text-[11px] font-mono font-bold text-slate-700 whitespace-nowrap">
                    {pageNumber} / {numPages}
                  </span>
                  <button
                    type="button"
                    onClick={handleNextPage}
                    disabled={pageNumber >= numPages}
                    title="Next page"
                    aria-label="Next page"
                    className="p-1.5 text-slate-700 hover:bg-slate-200/70 disabled:opacity-40 cursor-pointer border-none bg-transparent"
                  >
                    <ChevronRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              )}

              {/* Zoom Controls (No "Actual Size") */}
              <div className="inline-flex items-center rounded-lg border border-slate-200 bg-slate-50 overflow-hidden">
                <button
                  type="button"
                  onClick={handleZoomOut}
                  disabled={numericZoom <= 50}
                  title="Zoom out"
                  aria-label="Zoom out"
                  className="p-1.5 text-slate-700 hover:bg-slate-200/70 disabled:opacity-40 cursor-pointer border-none bg-transparent"
                >
                  <ZoomOut className="h-3.5 w-3.5" />
                </button>
                <span className="px-2 text-[11px] font-mono font-bold text-slate-700 min-w-[46px] text-center">
                  {zoom === 'auto' ? 'Auto' : `${zoom}%`}
                </span>
                <button
                  type="button"
                  onClick={handleZoomIn}
                  disabled={numericZoom >= 200}
                  title="Zoom in"
                  aria-label="Zoom in"
                  className="p-1.5 text-slate-700 hover:bg-slate-200/70 disabled:opacity-40 cursor-pointer border-none bg-transparent"
                >
                  <ZoomIn className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={handleResetAuto}
                  title="Automatic Zoom (Fit Page)"
                  aria-label="Reset to Automatic Zoom"
                  className="p-1.5 text-slate-600 hover:bg-slate-200/70 border-l border-slate-200 cursor-pointer bg-transparent"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                </button>
              </div>

              <button
                type="button"
                onClick={handlePrint}
                title="Open & Print PDF"
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-bold text-slate-700 transition-colors hover:border-primary hover:text-primary cursor-pointer"
              >
                <Printer className="h-3.5 w-3.5" />
                <span className="hidden md:inline">Print</span>
              </button>

              <button
                type="button"
                onClick={() => void handleToggleFullscreen()}
                title={isFullscreen ? 'Exit fullscreen' : 'Fullscreen preview'}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-bold text-slate-700 transition-colors hover:border-primary hover:text-primary cursor-pointer"
              >
                {isFullscreen ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
                <span className="hidden md:inline">{isFullscreen ? 'Exit' : 'Fullscreen'}</span>
              </button>

              <a
                href={pdfUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-bold text-slate-700 no-underline transition-colors hover:border-primary hover:text-primary"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Open PDF</span>
              </a>

              <a
                href={pdfUrl}
                download
                className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3 py-1.5 text-xs font-bold text-white no-underline transition-opacity hover:opacity-90"
              >
                <Download className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Download</span>
              </a>
            </div>
          </div>

          {/* Body: Flex Row so Sidebar & Right Page NEVER Overlap or Clip */}
          <div
            className="flex min-h-0 w-full flex-none overflow-hidden"
            style={
              isFullscreen
                ? { height: 'calc(100vh - 52px)' }
                : { height: `${height}px`, minHeight: `${height}px` }
            }
          >
            {/* Collapsible Pages Thumbnail Sidebar */}
            {sidebarOpen && (
              <aside className="w-[172px] shrink-0 overflow-y-auto border-r border-slate-200 bg-slate-50 p-2.5 flex flex-col gap-2">
                {pdfDoc && numPages > 0 ? (
                  Array.from({ length: numPages }, (_, i) => i + 1).map((pg) => (
                    <ThumbnailCanvas
                      key={pg}
                      pdfDoc={pdfDoc}
                      pageNumber={pg}
                      active={pg === pageNumber}
                      onClick={() => setPageNumber(pg)}
                    />
                  ))
                ) : (
                  <p className="text-[11px] text-slate-500 text-center py-4 m-0">
                    {loading ? 'Loading pages...' : 'No pages'}
                  </p>
                )}
              </aside>
            )}

            {/* Right-Side Auto-Fitting Canvas Viewport */}
            <div
              ref={viewportRef}
              className="flex-1 min-w-0 h-full overflow-auto bg-slate-200/70 p-4 flex items-start justify-center"
            >
              {loading ? (
                <div className="flex h-full items-center justify-center gap-2 text-xs font-bold text-slate-600">
                  <Loader2 className="h-4 w-4 animate-spin text-primary" />
                  Loading PDF preview...
                </div>
              ) : error ? (
                <div className="flex h-full flex-col items-center justify-center gap-3 text-center px-4">
                  <p className="text-xs font-semibold text-slate-700 m-0 max-w-md">{error}</p>
                  <div className="flex items-center gap-2">
                    <a
                      href={pdfUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 no-underline hover:border-primary hover:text-primary"
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                      Open PDF
                    </a>
                    <a
                      href={pdfUrl}
                      download
                      className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3 py-1.5 text-xs font-bold text-white no-underline"
                    >
                      <Download className="h-3.5 w-3.5" />
                      Download
                    </a>
                  </div>
                </div>
              ) : (
                <canvas
                  ref={canvasRef}
                  className="block rounded-md bg-white shadow-md"
                />
              )}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
