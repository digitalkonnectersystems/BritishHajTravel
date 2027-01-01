import { NextResponse } from 'next/server';
import { getCurrentSession } from '@/lib/auth';
import { isMissingAiTxtTableError } from '@/lib/aiTxtDb';
import { publishAiTxt } from '@/lib/aiTxtService';
import { AI_TXT_ADMIN_ROLES } from '@/lib/aiTxtTypes';

export async function POST() {
  const session = await getCurrentSession();
  if (!session) {
    return NextResponse.json({ success: false, error: 'Authentication required' }, { status: 401 });
  }
  if (!AI_TXT_ADMIN_ROLES.includes(session.role as (typeof AI_TXT_ADMIN_ROLES)[number])) {
    return NextResponse.json({ success: false, error: 'Forbidden: insufficient role permissions' }, { status: 403 });
  }

  try {
    const actor = session.email || String(session.userId);
    const overview = await publishAiTxt(actor);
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
    const msg = error instanceof Error ? error.message : 'Failed to publish AI.txt.';
    const status = msg.startsWith('Cannot publish') ? 400 : 500;
    console.error('[api/admin/seo/ai-txt/publish] POST failed:', error);
    return NextResponse.json({ success: false, error: status === 400 ? msg : 'Failed to publish AI.txt.' }, { status });
  }
}
