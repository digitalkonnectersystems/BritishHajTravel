import { NextRequest, NextResponse } from 'next/server';
import { getPublishedAiTxtForPublicRoute } from '@/lib/aiTxtService';
import {
  AI_TXT_CONTENT_TYPE_HEADER,
  AI_TXT_PUBLIC_CACHE_CONTROL,
} from '@/lib/aiTxtTypes';

export const revalidate = 0;

async function buildAiTxtResponse(request: NextRequest, isHead: boolean): Promise<NextResponse> {
  try {
    const published = await getPublishedAiTxtForPublicRoute();
    if (!published) {
      return new NextResponse(isHead ? null : 'Not Found\n', {
        status: 404,
        headers: {
          'Content-Type': AI_TXT_CONTENT_TYPE_HEADER,
          'Cache-Control': 'no-store',
          'X-Content-Type-Options': 'nosniff',
        },
      });
    }

    const etag = `"${published.contentHash.slice(0, 32)}"`;
    const ifNoneMatch = request.headers.get('if-none-match');

    const baseHeaders: Record<string, string> = {
      'Content-Type': AI_TXT_CONTENT_TYPE_HEADER,
      'Cache-Control': AI_TXT_PUBLIC_CACHE_CONTROL,
      ETag: etag,
      'X-Content-Type-Options': 'nosniff',
    };

    if (ifNoneMatch && ifNoneMatch.replace(/^W\//, '').trim() === etag) {
      return new NextResponse(null, { status: 304, headers: baseHeaders });
    }

    return new NextResponse(isHead ? null : published.content, {
      status: 200,
      headers: {
        ...baseHeaders,
        'Content-Length': String(published.utf8Bytes),
      },
    });
  } catch (error) {
    console.error('[ai.txt] Route error:', error);
    return new NextResponse(isHead ? null : 'Service temporarily unavailable\n', {
      status: 503,
      headers: {
        'Content-Type': AI_TXT_CONTENT_TYPE_HEADER,
        'Cache-Control': 'no-store',
        'Retry-After': '300',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  }
}

export async function GET(request: NextRequest) {
  return buildAiTxtResponse(request, false);
}

export async function HEAD(request: NextRequest) {
  return buildAiTxtResponse(request, true);
}
