import { NextRequest, NextResponse } from 'next/server';

export const runtime = 'nodejs';

const MAX_PDF_BYTES = 30 * 1024 * 1024; // 30 MB
const ALLOWED_HOSTS = new Set([
  'media.britishhajjtravel.com',
  'britishhajjtravel.com',
  'www.britishhajjtravel.com',
  'britishhajtravel.com',
  'www.britishhajtravel.com',
  'new.britishhajtravel.com',
]);

/**
 * Same-origin PDF proxy for trusted project media hosts so `pdfjs-dist` can
 * fetch PDFs without cross-origin CORS failures on any browser.
 */
export async function GET(request: NextRequest) {
  const rawUrl = request.nextUrl.searchParams.get('url') || '';
  if (!rawUrl) {
    return NextResponse.json({ error: 'Missing url parameter' }, { status: 400 });
  }

  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return NextResponse.json({ error: 'Invalid URL' }, { status: 400 });
  }

  if (parsed.protocol !== 'https:' || !ALLOWED_HOSTS.has(parsed.hostname.toLowerCase())) {
    return NextResponse.json({ error: 'URL host is not allowed for proxying' }, { status: 403 });
  }

  try {
    const upstream = await fetch(parsed.toString(), {
      method: 'GET',
      redirect: 'manual',
      headers: { Accept: 'application/pdf,*/*' },
      signal: AbortSignal.timeout(15000),
    });

    if (!upstream.ok) {
      return NextResponse.json(
        { error: `Upstream PDF returned HTTP ${upstream.status}` },
        { status: upstream.status === 404 ? 404 : 502 }
      );
    }

    const declaredLength = Number(upstream.headers.get('content-length') || '0');
    if (declaredLength > MAX_PDF_BYTES) {
      return NextResponse.json({ error: 'PDF exceeds 30 MB limit' }, { status: 413 });
    }

    const bytes = await upstream.arrayBuffer();
    if (bytes.byteLength > MAX_PDF_BYTES) {
      return NextResponse.json({ error: 'PDF exceeds 30 MB limit' }, { status: 413 });
    }

    return new NextResponse(new Uint8Array(bytes), {
      status: 200,
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': 'inline',
        'Accept-Ranges': 'bytes',
        'Cache-Control': 'public, max-age=3600',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  } catch (err) {
    console.error('[pdf-proxy] Failed to fetch PDF:', err);
    return NextResponse.json({ error: 'Failed to fetch PDF' }, { status: 502 });
  }
}
