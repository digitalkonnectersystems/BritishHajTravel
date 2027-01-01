import { NextRequest, NextResponse } from 'next/server';
import { getCurrentSession } from '@/lib/auth';
import { isMissingAiTxtTableError } from '@/lib/aiTxtDb';
import { getAiTxtAdminOverview, saveAiTxtDraftSettings } from '@/lib/aiTxtService';
import { AI_TXT_ADMIN_ROLES } from '@/lib/aiTxtTypes';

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
    const overview = await getAiTxtAdminOverview();
    return NextResponse.json(overview);
  } catch (error) {
    console.error('[api/admin/seo/ai-txt] GET failed:', error);
    return NextResponse.json({ success: false, error: 'Failed to load AI.txt configuration.' }, { status: 500 });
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
    const actor = auth.session.email || String(auth.session.userId);
    const overview = await saveAiTxtDraftSettings(body as Record<string, unknown>, actor);
    return NextResponse.json(overview);
  } catch (error) {
    if (isMissingAiTxtTableError(error)) {
      return NextResponse.json(
        {
          success: false,
          migrationRequired: true,
          error: 'AI.txt database tables are not installed yet. Run drizzle/ai_txt_upgrade.sql first.',
        },
        { status: 503 }
      );
    }
    const msg = error instanceof Error ? error.message : 'Failed to save AI.txt configuration.';
    const status = msg.startsWith('Invalid ') ? 400 : 500;
    console.error('[api/admin/seo/ai-txt] PUT failed:', error);
    return NextResponse.json({ success: false, error: status === 400 ? msg : 'Failed to save AI.txt configuration.' }, { status });
  }
}
