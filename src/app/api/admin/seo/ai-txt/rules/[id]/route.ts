import { NextRequest, NextResponse } from 'next/server';
import { getCurrentSession } from '@/lib/auth';
import {
  deleteAiTxtRule,
  isMissingAiTxtTableError,
  listAiTxtExcludedPaths,
  listAiTxtRules,
  updateAiTxtRule,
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

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireSeoAdmin();
  if (auth.error) return auth.error;

  const { id: rawId } = await context.params;
  const id = Number(rawId);
  if (!Number.isInteger(id) || id <= 0) {
    return NextResponse.json({ success: false, error: 'Invalid rule ID.' }, { status: 400 });
  }

  try {
    const body = await request.json().catch(() => null);
    if (!body || typeof body !== 'object') {
      return NextResponse.json({ success: false, error: 'Invalid JSON payload.' }, { status: 400 });
    }
    const actor = auth.session.email || String(auth.session.userId);
    const patch: Record<string, unknown> = { updatedBy: actor };

    if (body.ruleName !== undefined) {
      const cleaned = sanitizeSingleLine(body.ruleName, 180);
      if (!cleaned) {
        return NextResponse.json({ success: false, error: 'Rule name cannot be empty.' }, { status: 400 });
      }
      patch.ruleName = cleaned;
    }

    if (body.pathPattern !== undefined) {
      const norm = normalizeAiTxtPath(body.pathPattern);
      if (!norm.valid) {
        return NextResponse.json({ success: false, error: norm.error || 'Invalid path pattern.' }, { status: 400 });
      }
      patch.pathPattern = norm.path;
    }

    if (body.permission === 'allow' || body.permission === 'disallow') {
      patch.permission = body.permission;
    }

    if (typeof body.ruleType === 'string' && ['allow', 'disallow', 'crawler', 'content_type', 'custom'].includes(body.ruleType)) {
      patch.ruleType = body.ruleType;
    }

    if (typeof body.contentType === 'string') {
      patch.contentType = sanitizeSingleLine(body.contentType, 64) || 'all';
    }

    if (body.description !== undefined) {
      patch.description = typeof body.description === 'string' ? body.description.trim().slice(0, 1000) : null;
    }

    if (typeof body.isActive === 'boolean') {
      patch.isActive = body.isActive;
    }

    if (body.priority !== undefined && Number.isFinite(Number(body.priority))) {
      patch.priority = Math.round(Number(body.priority));
    }

    const updated = await updateAiTxtRule(id, patch, AI_TXT_DEFAULT_SITE_ID);
    if (!updated) {
      return NextResponse.json({ success: false, error: 'Rule not found.' }, { status: 404 });
    }

    const [ruleRows, exclRows] = await Promise.all([
      listAiTxtRules(AI_TXT_DEFAULT_SITE_ID, { includeInactive: true }),
      listAiTxtExcludedPaths(AI_TXT_DEFAULT_SITE_ID),
    ]);
    const rules = ruleRows.map(mapRuleRow);
    const conflicts = detectRuleConflicts(rules, exclRows.map(mapExcludedRow));

    return NextResponse.json({ success: true, rule: mapRuleRow(updated), rules, conflicts });
  } catch (error) {
    if (isMissingAiTxtTableError(error)) {
      return NextResponse.json(
        { success: false, migrationRequired: true, error: 'AI.txt database tables are not installed yet.' },
        { status: 503 }
      );
    }
    console.error('[api/admin/seo/ai-txt/rules/[id]] PATCH failed:', error);
    return NextResponse.json({ success: false, error: 'Failed to update rule.' }, { status: 500 });
  }
}

export async function DELETE(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireSeoAdmin();
  if (auth.error) return auth.error;

  const { id: rawId } = await context.params;
  const id = Number(rawId);
  if (!Number.isInteger(id) || id <= 0) {
    return NextResponse.json({ success: false, error: 'Invalid rule ID.' }, { status: 400 });
  }

  try {
    const actor = auth.session.email || String(auth.session.userId);
    const deleted = await deleteAiTxtRule(id, AI_TXT_DEFAULT_SITE_ID, actor);
    if (!deleted) {
      return NextResponse.json({ success: false, error: 'Rule not found.' }, { status: 404 });
    }

    const rules = (await listAiTxtRules(AI_TXT_DEFAULT_SITE_ID, { includeInactive: true })).map(mapRuleRow);
    return NextResponse.json({ success: true, rules });
  } catch (error) {
    if (isMissingAiTxtTableError(error)) {
      return NextResponse.json(
        { success: false, migrationRequired: true, error: 'AI.txt database tables are not installed yet.' },
        { status: 503 }
      );
    }
    console.error('[api/admin/seo/ai-txt/rules/[id]] DELETE failed:', error);
    return NextResponse.json({ success: false, error: 'Failed to delete rule.' }, { status: 500 });
  }
}
