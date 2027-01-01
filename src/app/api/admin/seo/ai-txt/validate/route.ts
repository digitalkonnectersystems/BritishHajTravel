import { NextResponse } from 'next/server';
import { getCurrentSession } from '@/lib/auth';
import { isMissingAiTxtTableError } from '@/lib/aiTxtDb';
import { validateAiTxtConfiguration } from '@/lib/aiTxtService';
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
    const result = await validateAiTxtConfiguration(actor);
    return NextResponse.json(result);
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
    console.error('[api/admin/seo/ai-txt/validate] POST failed:', error);
    return NextResponse.json({ success: false, error: 'Failed to validate AI.txt configuration.' }, { status: 500 });
  }
}
