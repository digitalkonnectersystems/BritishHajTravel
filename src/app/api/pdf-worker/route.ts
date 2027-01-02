import fs from 'fs/promises';
import path from 'path';
import { NextResponse } from 'next/server';

export const runtime = 'nodejs';

/**
 * Serves the local PDF.js ES module worker with an explicit `text/javascript`
 * Content-Type so production hosts that do not map `.mjs` MIME types still
 * initialize PDF.js cleanly across all browsers.
 */
export async function GET() {
  const candidates = [
    path.join(process.cwd(), 'public', 'pdf.worker.min.mjs'),
    path.join(process.cwd(), 'node_modules', 'pdfjs-dist', 'build', 'pdf.worker.min.mjs'),
  ];

  for (const filePath of candidates) {
    try {
      const content = await fs.readFile(filePath);
      return new NextResponse(new Uint8Array(content), {
        status: 200,
        headers: {
          'Content-Type': 'text/javascript; charset=utf-8',
          'Cache-Control': 'public, max-age=31536000, immutable',
          'X-Content-Type-Options': 'nosniff',
        },
      });
    } catch {
      // Try next candidate
    }
  }

  return new NextResponse('PDF worker not found', { status: 404 });
}
