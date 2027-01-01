import { NextResponse } from 'next/server';
import { getCurrentSession } from '@/lib/auth';
import { getAiTxtAdminOverview } from '@/lib/aiTxtService';
import { AI_TXT_ADMIN_ROLES } from '@/lib/aiTxtTypes';

/**
 * Lightweight read-only refresh endpoint.
 * Intentionally does NOT write to the database during periodic polling.
 */
export async function POST() {
  const session = await getCurrentSession();
  if (!session) {
    return NextResponse.json({ success: false, error: 'Authentication required' }, { status: 401 });
  }
  if (!AI_TXT_ADMIN_ROLES.includes(session.role as (typeof AI_TXT_ADMIN_ROLES)[number])) {
    return NextResponse.json({ success: false, error: 'Forbidden: insufficient role permissions' }, { status: 403 });
  }

  try {
    const overview = await getAiTxtAdminOverview();
    return NextResponse.json({ ...overview, refreshedAt: new Date().toISOString() });
  } catch (error) {
    console.error('[api/admin/seo/ai-txt/refresh] POST failed:', error);
    return NextResponse.json({ success: false, error: 'Failed to refresh AI.txt status.' }, { status: 500 });
  }
}
