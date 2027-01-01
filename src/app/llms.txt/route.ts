import { NextRequest, NextResponse } from 'next/server';
import {
  generateLlmsTxt,
  getLlmsTxtConfig,
  LLMS_TXT_CACHE_CONTROL,
  LLMS_TXT_CONTENT_TYPE,
} from '@/lib/llmsTxt';

export const revalidate = 0;

async function buildLlmsResponse(request: NextRequest, isHead: boolean): Promise<NextResponse> {
  try {
    const config = await getLlmsTxtConfig();
    if (!config.enabled) {
      return new NextResponse(isHead ? null : 'Not Found\n', {
        status: 404,
        headers: {
          'Content-Type': 'text/plain; charset=utf-8',
          'Cache-Control': 'no-store',
        },
      });
    }

    const generated = await generateLlmsTxt(config);
    const etag = `"${generated.stats.contentHash.slice(0, 32)}"`;
    const ifNoneMatch = request.headers.get('if-none-match');

    const baseHeaders: Record<string, string> = {
      'Content-Type': LLMS_TXT_CONTENT_TYPE,
      'Cache-Control': LLMS_TXT_CACHE_CONTROL,
      ETag: etag,
      'X-Content-Type-Options': 'nosniff',
    };

    if (ifNoneMatch && ifNoneMatch.replace(/^W\//, '').trim() === etag) {
      return new NextResponse(null, { status: 304, headers: baseHeaders });
    }

    return new NextResponse(isHead ? null : generated.content, {
      status: 200,
      headers: {
        ...baseHeaders,
        'Content-Length': String(generated.stats.utf8Bytes),
      },
    });
  } catch (error) {
    console.error('[llms.txt] Route error:', error);
    return new NextResponse(isHead ? null : 'Service temporarily unavailable\n', {
      status: 503,
      headers: {
        'Content-Type': 'text/plain; charset=utf-8',
        'Cache-Control': 'no-store',
        'Retry-After': '300',
      },
    });
  }
}

export async function GET(request: NextRequest) {
  return buildLlmsResponse(request, false);
}

export async function HEAD(request: NextRequest) {
  return buildLlmsResponse(request, true);
}
