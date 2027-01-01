import { NextRequest, NextResponse } from 'next/server';
import { getCurrentSession } from '@/lib/auth';
import {
  createAiTxtRule,
  duplicateAiTxtRule,
  isMissingAiTxtTableError,
  listAiTxtExcludedPaths,
  listAiTxtRules,
  reorderAiTxtRules,
} from '@/lib/aiTxtDb';
import { detectRuleConflicts, normalizeAiTxtPath, sanitizeSingleLine } from '@/lib/aiTxtGenerator';
import { mapExcludedRow, mapRuleRow } from '@/lib/aiTxtService';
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

export async function GET() {
  const auth = await requireSeoAdmin();
  if (auth.error) return auth.error;

  try {
    const [ruleRows, exclRows] = await Promise.all([
      listAiTxtRules(AI_TXT_DEFAULT_SITE_ID, { includeInactive: true }),
      listAiTxtExcludedPaths(AI_TXT_DEFAULT_SITE_ID),
    ]);
    const rules = ruleRows.map(mapRuleRow);
    const conflicts = detectRuleConflicts(rules, exclRows.map(mapExcludedRow));
    return NextResponse.json({ success: true, rules, conflicts });
  } catch (error) {
    if (isMissingAiTxtTableError(error)) {
      return NextResponse.json({ success: true, migrationRequired: true, rules: [], conflicts: [] });
    }
    console.error('[api/admin/seo/ai-txt/rules] GET failed:', error);
    return NextResponse.json({ success: false, error: 'Failed to load AI.txt rules.' }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  const auth = await requireSeoAdmin();
  if (auth.error) return auth.error;

  try {
    const body = await request.json().catch(() => null);
    if (!body || typeof body !== 'object') {
      return NextResponse.json({ success: false, error: 'Invalid JSON payload.' }, { status: 400 });
    }
    const actor = auth.session.email || String(auth.session.userId);
    const action = typeof body.action === 'string' ? body.action : 'create';

    if (action === 'reorder') {
      if (!Array.isArray(body.orderedIds)) {
        return NextResponse.json({ success: false, error: 'orderedIds array is required.' }, { status: 400 });
      }
      const ids = body.orderedIds.map((v: unknown) => Number(v)).filter((n: number) => Number.isInteger(n) && n > 0);
      const updated = await reorderAiTxtRules(ids, AI_TXT_DEFAULT_SITE_ID, actor);
      const rules = updated.map(mapRuleRow);
      return NextResponse.json({ success: true, rules });
    }

    if (action === 'duplicate') {
      const id = Number(body.id);
      if (!Number.isInteger(id) || id <= 0) {
        return NextResponse.json({ success: false, error: 'Valid rule id is required.' }, { status: 400 });
      }
      const duplicated = await duplicateAiTxtRule(id, AI_TXT_DEFAULT_SITE_ID, actor);
      if (!duplicated) {
        return NextResponse.json({ success: false, error: 'Rule not found.' }, { status: 404 });
      }
      const rules = (await listAiTxtRules(AI_TXT_DEFAULT_SITE_ID, { includeInactive: true })).map(mapRuleRow);
      return NextResponse.json({ success: true, rule: mapRuleRow(duplicated), rules });
    }

    // Create new rule
    const ruleName = sanitizeSingleLine(body.ruleName, 180);
    if (!ruleName) {
      return NextResponse.json({ success: false, error: 'Rule name is required.' }, { status: 400 });
    }
    const normPath = normalizeAiTxtPath(body.pathPattern);
    if (!normPath.valid) {
      return NextResponse.json({ success: false, error: normPath.error || 'Invalid path pattern.' }, { status: 400 });
    }
    const permission = body.permission === 'disallow' ? 'disallow' : 'allow';
    const validTypes = ['allow', 'disallow', 'crawler', 'content_type', 'custom'];
    const ruleType = validTypes.includes(String(body.ruleType)) ? String(body.ruleType) : permission;

    const created = await createAiTxtRule(
      {
        ruleName,
        ruleType,
        pathPattern: normPath.path,
        contentType: sanitizeSingleLine(body.contentType || 'all', 64) || 'all',
        permission,
        description: typeof body.description === 'string' ? body.description.trim().slice(0, 1000) : null,
        isActive: typeof body.isActive === 'boolean' ? body.isActive : true,
        priority: Number.isFinite(Number(body.priority)) ? Math.round(Number(body.priority)) : undefined,
        createdBy: actor,
        updatedBy: actor,
      },
      AI_TXT_DEFAULT_SITE_ID
    );

    const [ruleRows, exclRows] = await Promise.all([
      listAiTxtRules(AI_TXT_DEFAULT_SITE_ID, { includeInactive: true }),
      listAiTxtExcludedPaths(AI_TXT_DEFAULT_SITE_ID),
    ]);
    const rules = ruleRows.map(mapRuleRow);
    const conflicts = detectRuleConflicts(rules, exclRows.map(mapExcludedRow));

    return NextResponse.json({ success: true, rule: mapRuleRow(created), rules, conflicts }, { status: 201 });
  } catch (error) {
    if (isMissingAiTxtTableError(error)) {
      return NextResponse.json(
        { success: false, migrationRequired: true, error: 'AI.txt database tables are not installed yet.' },
        { status: 503 }
      );
    }
    console.error('[api/admin/seo/ai-txt/rules] POST failed:', error);
    return NextResponse.json({ success: false, error: 'Failed to update AI.txt rules.' }, { status: 500 });
  }
}
