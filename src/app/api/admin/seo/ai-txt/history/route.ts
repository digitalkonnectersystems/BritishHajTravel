import { NextRequest, NextResponse } from 'next/server';
import { getCurrentSession } from '@/lib/auth';
import { isMissingAiTxtTableError, listAiTxtLogs } from '@/lib/aiTxtDb';
import { mapLogRow, restoreAiTxtVersion } from '@/lib/aiTxtService';
import { AI_TXT_ADMIN_ROLES, AI_TXT_DEFAULT_SITE_ID } from '@/lib/aiTxtTypes';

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

export async function GET(request: NextRequest) {
  const auth = await requireSeoAdmin();
  if (auth.error) return auth.error;

  try {
    const limitParam = Number(request.nextUrl.searchParams.get('limit') || '50');
    const limit = Number.isFinite(limitParam) ? Math.min(100, Math.max(1, Math.round(limitParam))) : 50;
    const rows = await listAiTxtLogs(AI_TXT_DEFAULT_SITE_ID, { limit });
    return NextResponse.json({ success: true, logs: rows.map(mapLogRow) });
  } catch (error) {
    if (isMissingAiTxtTableError(error)) {
      return NextResponse.json({ success: true, migrationRequired: true, logs: [] });
    }
    console.error('[api/admin/seo/ai-txt/history] GET failed:', error);
    return NextResponse.json({ success: false, error: 'Failed to load AI.txt history.' }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  const auth = await requireSeoAdmin();
  if (auth.error) return auth.error;

  try {
    const body = await request.json().catch(() => null);
    const logId = Number(body?.logId ?? body?.id);
    if (!Number.isInteger(logId) || logId <= 0) {
      return NextResponse.json({ success: false, error: 'Valid history entry id is required.' }, { status: 400 });
    }
    const actor = auth.session.email || String(auth.session.userId);
    const overview = await restoreAiTxtVersion(logId, actor);
    return NextResponse.json(overview);
  } catch (error) {
    if (isMissingAiTxtTableError(error)) {
      return NextResponse.json(
        { success: false, migrationRequired: true, error: 'AI.txt database tables are not installed yet.' },
        { status: 503 }
      );
    }
    const msg = error instanceof Error ? error.message : 'Failed to restore AI.txt version.';
    const status = msg.includes('not found') ? 404 : msg.includes('snapshot') || msg.includes('validation') ? 400 : 500;
    console.error('[api/admin/seo/ai-txt/history] POST restore failed:', error);
    return NextResponse.json({ success: false, error: status === 500 ? 'Failed to restore AI.txt version.' : msg }, { status });
  }
}
