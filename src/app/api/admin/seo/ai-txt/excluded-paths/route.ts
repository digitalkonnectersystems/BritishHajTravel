import { NextRequest, NextResponse } from 'next/server';
import { getCurrentSession } from '@/lib/auth';
import {
  addAiTxtExcludedPath,
  deleteAiTxtExcludedPath,
  ensureSystemExcludedPathsInDb,
  isMissingAiTxtTableError,
  listAiTxtExcludedPaths,
  SystemExcludedPathError,
} from '@/lib/aiTxtDb';
import { normalizeAiTxtPath, sanitizeSingleLine } from '@/lib/aiTxtGenerator';
import { mapExcludedRow } from '@/lib/aiTxtService';
import {
  AI_TXT_ADMIN_ROLES,
  AI_TXT_DEFAULT_SITE_ID,
  DEFAULT_SYSTEM_EXCLUDED_PATHS,
  type AiTxtExcludedPathDto,
} from '@/lib/aiTxtTypes';

function mergeMissingSystemExcludedPaths(rows: AiTxtExcludedPathDto[]): AiTxtExcludedPathDto[] {
  const existingPatterns = new Set(rows.map((row) => row.pathPattern));
  const missingDefaults: AiTxtExcludedPathDto[] = DEFAULT_SYSTEM_EXCLUDED_PATHS.filter(
    (p) => !existingPatterns.has(p.pathPattern)
  ).map((p, i) => ({
    id: -(i + 1),
    siteId: AI_TXT_DEFAULT_SITE_ID,
    pathPattern: p.pathPattern,
    reason: p.reason,
    isSystem: true,
    createdBy: null,
    createdAt: null,
    updatedAt: null,
  }));

  return [...missingDefaults, ...rows].sort((a, b) => {
    if (a.isSystem !== b.isSystem) return a.isSystem ? -1 : 1;
    return a.pathPattern.localeCompare(b.pathPattern);
  });
}

function isDefaultSystemExcludedPattern(pattern: string): boolean {
  const normalized = normalizeAiTxtPath(pattern);
  const candidate = normalized.valid ? normalized.path : pattern.trim();
  return DEFAULT_SYSTEM_EXCLUDED_PATHS.some((p) => p.pathPattern === candidate);
}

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
    const rows = await listAiTxtExcludedPaths(AI_TXT_DEFAULT_SITE_ID);
    const excludedPaths = mergeMissingSystemExcludedPaths(rows.map(mapExcludedRow));
    return NextResponse.json({ success: true, excludedPaths });
  } catch (error) {
    if (isMissingAiTxtTableError(error)) {
      return NextResponse.json({
        success: true,
        migrationRequired: true,
        excludedPaths: DEFAULT_SYSTEM_EXCLUDED_PATHS.map((p, i) => ({
          id: -(i + 1),
          siteId: AI_TXT_DEFAULT_SITE_ID,
          pathPattern: p.pathPattern,
          reason: p.reason,
          isSystem: true,
          createdBy: null,
          createdAt: null,
          updatedAt: null,
        })),
      });
    }
    console.error('[api/admin/seo/ai-txt/excluded-paths] GET failed:', error);
    return NextResponse.json({ success: false, error: 'Failed to load excluded paths.' }, { status: 500 });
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
    const norm = normalizeAiTxtPath(body.pathPattern);
    if (!norm.valid) {
      return NextResponse.json({ success: false, error: norm.error || 'Invalid path pattern.' }, { status: 400 });
    }

    const actor = auth.session.email || String(auth.session.userId);
    await ensureSystemExcludedPathsInDb(actor, AI_TXT_DEFAULT_SITE_ID);
    const created = await addAiTxtExcludedPath(
      {
        pathPattern: norm.path,
        reason: sanitizeSingleLine(body.reason, 255) || 'Excluded by administrator',
        isSystem: false,
        createdBy: actor,
      },
      AI_TXT_DEFAULT_SITE_ID
    );
    const excludedPaths = mergeMissingSystemExcludedPaths(
      (await listAiTxtExcludedPaths(AI_TXT_DEFAULT_SITE_ID)).map(mapExcludedRow)
    );
    return NextResponse.json({ success: true, excludedPath: mapExcludedRow(created), excludedPaths }, { status: 201 });
  } catch (error) {
    if (isMissingAiTxtTableError(error)) {
      return NextResponse.json(
        { success: false, migrationRequired: true, error: 'AI.txt database tables are not installed yet.' },
        { status: 503 }
      );
    }
    console.error('[api/admin/seo/ai-txt/excluded-paths] POST failed:', error);
    return NextResponse.json({ success: false, error: 'Failed to add excluded path.' }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest) {
  const auth = await requireSeoAdmin();
  if (auth.error) return auth.error;

  try {
    const body = await request.json().catch(() => null);
    const idParam = request.nextUrl.searchParams.get('id');
    const pathParam = request.nextUrl.searchParams.get('pathPattern');

    const target: number | string | null =
      idParam && Number.isInteger(Number(idParam))
        ? Number(idParam)
        : pathParam
          ? pathParam
          : body && typeof body === 'object'
            ? Number.isInteger(Number(body.id))
              ? Number(body.id)
              : typeof body.pathPattern === 'string'
                ? body.pathPattern
                : null
            : null;

    if (target === null) {
      return NextResponse.json({ success: false, error: 'Excluded path id or pathPattern is required.' }, { status: 400 });
    }

    if (typeof target === 'number' && target < 0) {
      return NextResponse.json(
        { success: false, error: 'System excluded paths cannot be deleted.' },
        { status: 403 }
      );
    }

    const removed = await deleteAiTxtExcludedPath(target, AI_TXT_DEFAULT_SITE_ID);
    if (!removed) {
      if (typeof target === 'string' && isDefaultSystemExcludedPattern(target)) {
        return NextResponse.json(
          { success: false, error: 'System excluded paths cannot be deleted.' },
          { status: 403 }
        );
      }
      return NextResponse.json({ success: false, error: 'Excluded path not found.' }, { status: 404 });
    }

    const excludedPaths = mergeMissingSystemExcludedPaths(
      (await listAiTxtExcludedPaths(AI_TXT_DEFAULT_SITE_ID)).map(mapExcludedRow)
    );
    return NextResponse.json({ success: true, excludedPaths });
  } catch (error) {
    if (
      error instanceof SystemExcludedPathError ||
      (typeof error === 'object' &&
        error !== null &&
        (error as { code?: unknown }).code === 'SYSTEM_EXCLUDED_PATH')
    ) {
      return NextResponse.json(
        { success: false, error: 'System excluded paths cannot be deleted.' },
        { status: 403 }
      );
    }
    if (isMissingAiTxtTableError(error)) {
      return NextResponse.json(
        { success: false, migrationRequired: true, error: 'AI.txt database tables are not installed yet.' },
        { status: 503 }
      );
    }
    console.error('[api/admin/seo/ai-txt/excluded-paths] DELETE failed:', error);
    return NextResponse.json({ success: false, error: 'Failed to remove excluded path.' }, { status: 500 });
  }
}
