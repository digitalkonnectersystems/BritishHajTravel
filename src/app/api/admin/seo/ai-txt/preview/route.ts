import { NextRequest, NextResponse } from 'next/server';
import { getCurrentSession } from '@/lib/auth';
import { generateDraftPreview } from '@/lib/aiTxtService';
import { AI_TXT_ADMIN_ROLES } from '@/lib/aiTxtTypes';

export async function POST(request: NextRequest) {
  const session = await getCurrentSession();
  if (!session) {
    return NextResponse.json({ success: false, error: 'Authentication required' }, { status: 401 });
  }
  if (!AI_TXT_ADMIN_ROLES.includes(session.role as (typeof AI_TXT_ADMIN_ROLES)[number])) {
    return NextResponse.json({ success: false, error: 'Forbidden: insufficient role permissions' }, { status: 403 });
  }

  try {
    const body = await request.json().catch(() => ({}));
    const payload = body && typeof body === 'object' ? (body as Record<string, unknown>) : {};
    const preview = await generateDraftPreview(payload);
    return NextResponse.json({ success: true, ...preview });
  } catch (error) {
    console.error('[api/admin/seo/ai-txt/preview] POST failed:', error);
    return NextResponse.json({ success: false, error: 'Failed to generate AI.txt preview.' }, { status: 500 });
  }
}
