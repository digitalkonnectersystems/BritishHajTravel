import { NextRequest, NextResponse } from 'next/server';
import { getCurrentSession } from '@/lib/auth';
import { AI_TXT_ADMIN_ROLES } from '@/lib/aiTxtTypes';
import {
  generateLlmsTxt,
  getLlmsTxtConfig,
  LLMS_TXT_CONTENT_TYPE,
  saveLlmsTxtConfig,
} from '@/lib/llmsTxt';

async function requireSeoAdmin() {
  const session = await getCurrentSession();
  if (!session) {
    return { error: NextResponse.json({ success: false, error: 'Authentication required' }, { status: 401 }) };
  }
  if (!AI_TXT_ADMIN_ROLES.includes(session.role as (typeof AI_TXT_ADMIN_ROLES)[number])) {
    return { error: NextResponse.json({ success: false, error: 'Forbidden: insufficient role permissions' }, { status: 403 }) };
  }
  return { session };
}

export async function GET() {
  const auth = await requireSeoAdmin();
  if (auth.error) return auth.error;

  try {
    const config = await getLlmsTxtConfig();
    const generated = await generateLlmsTxt(config);

    return NextResponse.json({
      success: true,
      config,
      content: generated.content,
      stats: generated.stats,
      endpoint: {
        canonicalOrigin: generated.canonicalOrigin,
        publicUrl: generated.publicUrl,
        contentType: LLMS_TXT_CONTENT_TYPE,
        servesStatus: config.enabled ? 200 : 404,
      },
    });
  } catch (error) {
    console.error('[api/admin/seo/llms-txt] GET failed:', error);
    return NextResponse.json(
      { success: false, error: 'Failed to load LLMs.txt configuration.' },
      { status: 500 }
    );
  }
}

export async function PUT(request: NextRequest) {
  const auth = await requireSeoAdmin();
  if (auth.error) return auth.error;

  try {
    const body = await request.json().catch(() => null);
    if (!body || typeof body !== 'object') {
      return NextResponse.json({ success: false, error: 'Invalid JSON payload.' }, { status: 400 });
    }

    const updated = await saveLlmsTxtConfig({
      enabled: typeof body.enabled === 'boolean' ? body.enabled : undefined,
      siteTitle: typeof body.siteTitle === 'string' ? body.siteTitle : undefined,
      summary: typeof body.summary === 'string' ? body.summary : undefined,
      additionalNotes: typeof body.additionalNotes === 'string' ? body.additionalNotes : undefined,
      sections: body.sections && typeof body.sections === 'object' ? body.sections : undefined,
      maxLinksPerSection:
        body.maxLinksPerSection !== undefined ? Number(body.maxLinksPerSection) : undefined,
      customLinks: Array.isArray(body.customLinks) ? body.customLinks : undefined,
      excludedPaths: Array.isArray(body.excludedPaths) ? body.excludedPaths : undefined,
    });

    const generated = await generateLlmsTxt(updated);
    const synced = await saveLlmsTxtConfig({
      lastGeneratedAt: new Date().toISOString(),
      contentHash: generated.stats.contentHash,
    });

    return NextResponse.json({
      success: true,
      config: synced,
      content: generated.content,
      stats: generated.stats,
      endpoint: {
        canonicalOrigin: generated.canonicalOrigin,
        publicUrl: generated.publicUrl,
        contentType: LLMS_TXT_CONTENT_TYPE,
        servesStatus: synced.enabled ? 200 : 404,
      },
    });
  } catch (error) {
    console.error('[api/admin/seo/llms-txt] PUT failed:', error);
    return NextResponse.json(
      { success: false, error: 'Failed to save LLMs.txt configuration.' },
      { status: 500 }
    );
  }
}

export async function POST() {
  const auth = await requireSeoAdmin();
  if (auth.error) return auth.error;

  try {
    const config = await getLlmsTxtConfig();
    const generated = await generateLlmsTxt(config);
    const synced = await saveLlmsTxtConfig({
      lastGeneratedAt: new Date().toISOString(),
      contentHash: generated.stats.contentHash,
    });

    return NextResponse.json({
      success: true,
      config: synced,
      content: generated.content,
      stats: generated.stats,
      endpoint: {
        canonicalOrigin: generated.canonicalOrigin,
        publicUrl: generated.publicUrl,
        contentType: LLMS_TXT_CONTENT_TYPE,
        servesStatus: synced.enabled ? 200 : 404,
      },
    });
  } catch (error) {
    console.error('[api/admin/seo/llms-txt] POST sync failed:', error);
    return NextResponse.json(
      { success: false, error: 'Failed to refresh LLMs.txt output.' },
      { status: 500 }
    );
  }
}
