import { and, asc, desc, eq, inArray, isNull } from 'drizzle-orm';
import { db } from '@/db';
import {
  aiTxtExcludedPaths,
  aiTxtGenerationLogs,
  aiTxtRules,
  aiTxtSettings,
} from '@/db/schema';
import { DEFAULT_SYSTEM_EXCLUDED_PATHS } from '@/lib/aiTxtTypes';

export const DEFAULT_AI_TXT_SITE_ID = 'default';

export type AiTxtSettingsRow = typeof aiTxtSettings.$inferSelect;
export type NewAiTxtSettingsRow = typeof aiTxtSettings.$inferInsert;
export type AiTxtRuleRow = typeof aiTxtRules.$inferSelect;
export type NewAiTxtRuleRow = typeof aiTxtRules.$inferInsert;
export type AiTxtExcludedPathRow = typeof aiTxtExcludedPaths.$inferSelect;
export type NewAiTxtExcludedPathRow = typeof aiTxtExcludedPaths.$inferInsert;
export type AiTxtGenerationLogRow = typeof aiTxtGenerationLogs.$inferSelect;
export type NewAiTxtGenerationLogRow = typeof aiTxtGenerationLogs.$inferInsert;

/**
 * Checks whether a database error indicates a missing AI.txt table
 * (MySQL ER_NO_SUCH_TABLE / errno 1146), including wrapped Drizzle causes.
 */
export function isMissingAiTxtTableError(err: unknown): boolean {
  const seen = new Set<unknown>();
  let current: unknown = err;

  while (current && typeof current === 'object' && !seen.has(current)) {
    seen.add(current);
    const e = current as {
      code?: unknown;
      errno?: unknown;
      sqlState?: unknown;
      message?: unknown;
      cause?: unknown;
    };

    if (e.code === 'ER_NO_SUCH_TABLE' || e.errno === 1146) {
      return true;
    }

    if (
      typeof e.message === 'string' &&
      /Table '.*ai_txt_.*' doesn't exist/i.test(e.message)
    ) {
      return true;
    }

    current = e.cause;
  }

  return false;
}

function isDuplicateKeyError(err: unknown): boolean {
  const seen = new Set<unknown>();
  let current: unknown = err;

  while (current && typeof current === 'object' && !seen.has(current)) {
    seen.add(current);
    const e = current as {
      code?: unknown;
      errno?: unknown;
      message?: unknown;
      cause?: unknown;
    };

    if (e.code === 'ER_DUP_ENTRY' || e.errno === 1062) {
      return true;
    }

    if (typeof e.message === 'string' && /Duplicate entry/i.test(e.message)) {
      return true;
    }

    current = e.cause;
  }

  return false;
}

export class SystemExcludedPathError extends Error {
  readonly code = 'SYSTEM_EXCLUDED_PATH';
  readonly statusCode = 403;

  constructor(pathPattern?: string) {
    super(
      pathPattern
        ? `System excluded path "${pathPattern}" cannot be deleted.`
        : 'System excluded paths cannot be deleted.'
    );
    this.name = 'SystemExcludedPathError';
  }
}

function normalizeSiteId(siteId?: string): string {
  const cleaned = siteId?.trim();
  return cleaned && cleaned.length > 0 ? cleaned.slice(0, 64) : DEFAULT_AI_TXT_SITE_ID;
}

// ---------------------------------------------------------------------------
// Settings CRUD
// ---------------------------------------------------------------------------

export async function getAiTxtSettingsRow(
  siteId: string = DEFAULT_AI_TXT_SITE_ID
): Promise<AiTxtSettingsRow | null> {
  const targetSiteId = normalizeSiteId(siteId);
  const rows = await db
    .select()
    .from(aiTxtSettings)
    .where(and(eq(aiTxtSettings.siteId, targetSiteId), isNull(aiTxtSettings.deletedAt)))
    .limit(1);

  return rows[0] ?? null;
}

export type AiTxtSettingsUpdateInput = Partial<
  Omit<NewAiTxtSettingsRow, 'id' | 'siteId' | 'createdAt' | 'updatedAt'>
>;

export async function upsertAiTxtSettingsRow(
  input: AiTxtSettingsUpdateInput,
  siteId: string = DEFAULT_AI_TXT_SITE_ID
): Promise<AiTxtSettingsRow> {
  const targetSiteId = normalizeSiteId(siteId);

  return db.transaction(async (tx) => {
    const existingRows = await tx
      .select()
      .from(aiTxtSettings)
      .where(eq(aiTxtSettings.siteId, targetSiteId))
      .limit(1);

    const existing = existingRows[0];

    if (!existing) {
      const insertPayload: NewAiTxtSettingsRow = {
        siteId: targetSiteId,
        enabled: false,
        specification: 'spawning-ai-txt',
        specificationVersion: '1.0',
        policyMode: 'spawning',
        configurationVersion: 1,
        validationStatus: 'not_validated',
        autoRefreshEnabled: true,
        refreshInterval: 300,
        ...input,
        deletedAt: null,
      };

      const [result] = await tx.insert(aiTxtSettings).values(insertPayload);
      const inserted = await tx
        .select()
        .from(aiTxtSettings)
        .where(eq(aiTxtSettings.id, Number(result.insertId)))
        .limit(1);

      return inserted[0];
    }

    await tx
      .update(aiTxtSettings)
      .set({
        ...input,
        deletedAt: null,
        updatedAt: new Date(),
      })
      .where(eq(aiTxtSettings.id, existing.id));

    const updated = await tx
      .select()
      .from(aiTxtSettings)
      .where(eq(aiTxtSettings.id, existing.id))
      .limit(1);

    return updated[0];
  });
}

export async function resetAiTxtSettingsRow(
  defaults: AiTxtSettingsUpdateInput = {},
  siteId: string = DEFAULT_AI_TXT_SITE_ID,
  updatedBy?: string
): Promise<AiTxtSettingsRow> {
  const targetSiteId = normalizeSiteId(siteId);

  const resetValues: AiTxtSettingsUpdateInput = {
    enabled: false,
    specification: 'spawning-ai-txt',
    specificationVersion: '1.0',
    policyMode: 'spawning',
    websiteName: null,
    websiteDescription: null,
    contentOwner: null,
    contactEmail: null,
    attribution: null,
    copyrightNotice: null,
    licensingUrl: null,
    privacyPolicyUrl: null,
    termsUrl: null,
    policySettings: null,
    contentTypeSettings: null,
    customContent: null,
    generatedContent: null,
    publishedContent: null,
    contentHash: null,
    configurationVersion: 1,
    validationStatus: 'not_validated',
    validationErrors: null,
    lastGeneratedAt: null,
    lastPublishedAt: null,
    lastSyncedAt: null,
    lastValidatedAt: null,
    autoRefreshEnabled: true,
    refreshInterval: 300,
    ...defaults,
    updatedBy: updatedBy ?? defaults.updatedBy ?? null,
    deletedAt: null,
  };

  return upsertAiTxtSettingsRow(resetValues, targetSiteId);
}

// ---------------------------------------------------------------------------
// Rules CRUD
// ---------------------------------------------------------------------------

export async function listAiTxtRules(
  siteId: string = DEFAULT_AI_TXT_SITE_ID,
  options?: { includeInactive?: boolean }
): Promise<AiTxtRuleRow[]> {
  const targetSiteId = normalizeSiteId(siteId);
  const includeInactive = options?.includeInactive ?? true;

  const whereClause = includeInactive
    ? and(eq(aiTxtRules.siteId, targetSiteId), isNull(aiTxtRules.deletedAt))
    : and(
        eq(aiTxtRules.siteId, targetSiteId),
        eq(aiTxtRules.isActive, true),
        isNull(aiTxtRules.deletedAt)
      );

  return db
    .select()
    .from(aiTxtRules)
    .where(whereClause)
    .orderBy(asc(aiTxtRules.priority), asc(aiTxtRules.id));
}

export async function getAiTxtRuleById(
  id: number,
  siteId: string = DEFAULT_AI_TXT_SITE_ID
): Promise<AiTxtRuleRow | null> {
  const targetSiteId = normalizeSiteId(siteId);
  const rows = await db
    .select()
    .from(aiTxtRules)
    .where(
      and(
        eq(aiTxtRules.id, id),
        eq(aiTxtRules.siteId, targetSiteId),
        isNull(aiTxtRules.deletedAt)
      )
    )
    .limit(1);

  return rows[0] ?? null;
}

export type CreateAiTxtRuleInput = {
  ruleName: string;
  ruleType: string;
  pathPattern: string;
  contentType?: string;
  permission: string;
  description?: string | null;
  isActive?: boolean;
  priority?: number;
  createdBy?: string | null;
  updatedBy?: string | null;
};

export async function createAiTxtRule(
  input: CreateAiTxtRuleInput,
  siteId: string = DEFAULT_AI_TXT_SITE_ID
): Promise<AiTxtRuleRow> {
  const targetSiteId = normalizeSiteId(siteId);

  return db.transaction(async (tx) => {
    let priority = input.priority;
    if (priority === undefined) {
      const existing = await tx
        .select({ priority: aiTxtRules.priority })
        .from(aiTxtRules)
        .where(and(eq(aiTxtRules.siteId, targetSiteId), isNull(aiTxtRules.deletedAt)))
        .orderBy(desc(aiTxtRules.priority))
        .limit(1);
      priority = existing[0] ? existing[0].priority + 10 : 10;
    }

    const [result] = await tx.insert(aiTxtRules).values({
      siteId: targetSiteId,
      ruleName: input.ruleName,
      ruleType: input.ruleType,
      pathPattern: input.pathPattern,
      contentType: input.contentType ?? 'all',
      permission: input.permission,
      description: input.description ?? null,
      isActive: input.isActive ?? true,
      priority,
      createdBy: input.createdBy ?? null,
      updatedBy: input.updatedBy ?? input.createdBy ?? null,
    });

    const created = await tx
      .select()
      .from(aiTxtRules)
      .where(eq(aiTxtRules.id, Number(result.insertId)))
      .limit(1);

    return created[0];
  });
}

export type UpdateAiTxtRuleInput = Partial<CreateAiTxtRuleInput>;

export async function updateAiTxtRule(
  id: number,
  input: UpdateAiTxtRuleInput,
  siteId: string = DEFAULT_AI_TXT_SITE_ID
): Promise<AiTxtRuleRow | null> {
  const targetSiteId = normalizeSiteId(siteId);

  const existing = await getAiTxtRuleById(id, targetSiteId);
  if (!existing) {
    return null;
  }

  await db
    .update(aiTxtRules)
    .set({
      ...input,
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(aiTxtRules.id, id),
        eq(aiTxtRules.siteId, targetSiteId),
        isNull(aiTxtRules.deletedAt)
      )
    );

  return getAiTxtRuleById(id, targetSiteId);
}

export async function deleteAiTxtRule(
  id: number,
  siteId: string = DEFAULT_AI_TXT_SITE_ID,
  updatedBy?: string
): Promise<boolean> {
  const targetSiteId = normalizeSiteId(siteId);
  const existing = await getAiTxtRuleById(id, targetSiteId);
  if (!existing) {
    return false;
  }

  await db
    .update(aiTxtRules)
    .set({
      deletedAt: new Date(),
      isActive: false,
      updatedBy: updatedBy ?? existing.updatedBy,
      updatedAt: new Date(),
    })
    .where(and(eq(aiTxtRules.id, id), eq(aiTxtRules.siteId, targetSiteId)));

  return true;
}

export async function reorderAiTxtRules(
  orderedIds: number[],
  siteId: string = DEFAULT_AI_TXT_SITE_ID,
  updatedBy?: string
): Promise<AiTxtRuleRow[]> {
  const targetSiteId = normalizeSiteId(siteId);
  const uniqueIds = Array.from(new Set(orderedIds.filter((n) => Number.isInteger(n) && n > 0)));

  return db.transaction(async (tx) => {
    for (let i = 0; i < uniqueIds.length; i++) {
      await tx
        .update(aiTxtRules)
        .set({
          priority: (i + 1) * 10,
          ...(updatedBy !== undefined ? { updatedBy } : {}),
          updatedAt: new Date(),
        })
        .where(
          and(
            eq(aiTxtRules.id, uniqueIds[i]),
            eq(aiTxtRules.siteId, targetSiteId),
            isNull(aiTxtRules.deletedAt)
          )
        );
    }

    return tx
      .select()
      .from(aiTxtRules)
      .where(and(eq(aiTxtRules.siteId, targetSiteId), isNull(aiTxtRules.deletedAt)))
      .orderBy(asc(aiTxtRules.priority), asc(aiTxtRules.id));
  });
}

export async function duplicateAiTxtRule(
  id: number,
  siteId: string = DEFAULT_AI_TXT_SITE_ID,
  createdBy?: string
): Promise<AiTxtRuleRow | null> {
  const targetSiteId = normalizeSiteId(siteId);
  const existing = await getAiTxtRuleById(id, targetSiteId);
  if (!existing) {
    return null;
  }

  const copySuffix = ' (Copy)';
  const baseName = existing.ruleName.slice(0, Math.max(1, 180 - copySuffix.length));

  return createAiTxtRule(
    {
      ruleName: `${baseName}${copySuffix}`,
      ruleType: existing.ruleType,
      pathPattern: existing.pathPattern,
      contentType: existing.contentType,
      permission: existing.permission,
      description: existing.description,
      isActive: false,
      priority: existing.priority + 1,
      createdBy: createdBy ?? existing.createdBy,
      updatedBy: createdBy ?? existing.updatedBy,
    },
    targetSiteId
  );
}

// ---------------------------------------------------------------------------
// Excluded Paths CRUD
// ---------------------------------------------------------------------------

export async function listAiTxtExcludedPaths(
  siteId: string = DEFAULT_AI_TXT_SITE_ID
): Promise<AiTxtExcludedPathRow[]> {
  const targetSiteId = normalizeSiteId(siteId);
  return db
    .select()
    .from(aiTxtExcludedPaths)
    .where(eq(aiTxtExcludedPaths.siteId, targetSiteId))
    .orderBy(desc(aiTxtExcludedPaths.isSystem), asc(aiTxtExcludedPaths.pathPattern));
}

export type AddAiTxtExcludedPathInput = {
  pathPattern: string;
  reason?: string | null;
  isSystem?: boolean;
  createdBy?: string | null;
};

export async function addAiTxtExcludedPath(
  input: AddAiTxtExcludedPathInput,
  siteId: string = DEFAULT_AI_TXT_SITE_ID
): Promise<AiTxtExcludedPathRow> {
  const targetSiteId = normalizeSiteId(siteId);

  return db.transaction(async (tx) => {
    const existingRows = await tx
      .select()
      .from(aiTxtExcludedPaths)
      .where(
        and(
          eq(aiTxtExcludedPaths.siteId, targetSiteId),
          eq(aiTxtExcludedPaths.pathPattern, input.pathPattern)
        )
      )
      .limit(1);

    if (existingRows[0]) {
      await tx
        .update(aiTxtExcludedPaths)
        .set({
          reason: input.reason ?? existingRows[0].reason,
          updatedAt: new Date(),
        })
        .where(eq(aiTxtExcludedPaths.id, existingRows[0].id));

      const refreshed = await tx
        .select()
        .from(aiTxtExcludedPaths)
        .where(eq(aiTxtExcludedPaths.id, existingRows[0].id))
        .limit(1);

      return refreshed[0];
    }

    const [result] = await tx.insert(aiTxtExcludedPaths).values({
      siteId: targetSiteId,
      pathPattern: input.pathPattern,
      reason: input.reason ?? null,
      isSystem: input.isSystem ?? false,
      createdBy: input.createdBy ?? null,
    });

    const created = await tx
      .select()
      .from(aiTxtExcludedPaths)
      .where(eq(aiTxtExcludedPaths.id, Number(result.insertId)))
      .limit(1);

    return created[0];
  });
}

export async function ensureSystemExcludedPathsInDb(
  actor?: string,
  siteId: string = DEFAULT_AI_TXT_SITE_ID
): Promise<AiTxtExcludedPathRow[]> {
  const targetSiteId = normalizeSiteId(siteId);
  const existing = await listAiTxtExcludedPaths(targetSiteId);
  const existingPatterns = new Set(existing.map((row) => row.pathPattern));
  const missing = DEFAULT_SYSTEM_EXCLUDED_PATHS.filter(
    (item) => !existingPatterns.has(item.pathPattern)
  );

  if (missing.length === 0) {
    return existing;
  }

  for (const item of missing) {
    try {
      await db.insert(aiTxtExcludedPaths).values({
        siteId: targetSiteId,
        pathPattern: item.pathPattern,
        reason: item.reason,
        isSystem: true,
        createdBy: actor ?? null,
      });
    } catch (err) {
      if (!isDuplicateKeyError(err)) {
        throw err;
      }
    }
  }

  return listAiTxtExcludedPaths(targetSiteId);
}

export async function deleteAiTxtExcludedPath(
  idOrPattern: number | string,
  siteId: string = DEFAULT_AI_TXT_SITE_ID
): Promise<boolean> {
  const targetSiteId = normalizeSiteId(siteId);

  const matchClause =
    typeof idOrPattern === 'number'
      ? and(eq(aiTxtExcludedPaths.id, idOrPattern), eq(aiTxtExcludedPaths.siteId, targetSiteId))
      : and(
          eq(aiTxtExcludedPaths.pathPattern, idOrPattern),
          eq(aiTxtExcludedPaths.siteId, targetSiteId)
        );

  const existing = await db.select().from(aiTxtExcludedPaths).where(matchClause).limit(1);
  if (!existing[0]) {
    return false;
  }

  if (existing[0].isSystem) {
    throw new SystemExcludedPathError(existing[0].pathPattern);
  }

  await db.delete(aiTxtExcludedPaths).where(eq(aiTxtExcludedPaths.id, existing[0].id));
  return true;
}

export async function replaceAiTxtExcludedPaths(
  paths: AddAiTxtExcludedPathInput[],
  siteId: string = DEFAULT_AI_TXT_SITE_ID
): Promise<AiTxtExcludedPathRow[]> {
  const targetSiteId = normalizeSiteId(siteId);

  const seen = new Set<string>();
  const deduped = paths.filter((entry) => {
    const key = entry.pathPattern;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });

  return db.transaction(async (tx) => {
    await tx.delete(aiTxtExcludedPaths).where(eq(aiTxtExcludedPaths.siteId, targetSiteId));

    if (deduped.length > 0) {
      await tx.insert(aiTxtExcludedPaths).values(
        deduped.map((entry) => ({
          siteId: targetSiteId,
          pathPattern: entry.pathPattern,
          reason: entry.reason ?? null,
          isSystem: entry.isSystem ?? false,
          createdBy: entry.createdBy ?? null,
        }))
      );
    }

    return tx
      .select()
      .from(aiTxtExcludedPaths)
      .where(eq(aiTxtExcludedPaths.siteId, targetSiteId))
      .orderBy(desc(aiTxtExcludedPaths.isSystem), asc(aiTxtExcludedPaths.pathPattern));
  });
}

// ---------------------------------------------------------------------------
// Generation History & Activity Logs
// ---------------------------------------------------------------------------

export type LogAiTxtActivityInput = {
  action: string;
  result: string;
  contentVersion?: number;
  contentHash?: string | null;
  contentSnapshot?: string | null;
  fileSizeBytes?: number;
  errorMessage?: string | null;
  userId?: string | null;
};

export async function logAiTxtActivity(
  input: LogAiTxtActivityInput,
  siteId: string = DEFAULT_AI_TXT_SITE_ID
): Promise<AiTxtGenerationLogRow> {
  const targetSiteId = normalizeSiteId(siteId);

  const [result] = await db.insert(aiTxtGenerationLogs).values({
    siteId: targetSiteId,
    action: input.action,
    result: input.result,
    contentVersion: input.contentVersion ?? 1,
    contentHash: input.contentHash ?? null,
    contentSnapshot: input.contentSnapshot ?? null,
    fileSizeBytes: input.fileSizeBytes ?? 0,
    errorMessage: input.errorMessage ?? null,
    userId: input.userId ?? null,
  });

  const rows = await db
    .select()
    .from(aiTxtGenerationLogs)
    .where(eq(aiTxtGenerationLogs.id, Number(result.insertId)))
    .limit(1);

  return rows[0];
}

export async function listAiTxtLogs(
  siteId: string = DEFAULT_AI_TXT_SITE_ID,
  options?: { limit?: number; actionsOnly?: string[] }
): Promise<AiTxtGenerationLogRow[]> {
  const targetSiteId = normalizeSiteId(siteId);
  const limit = Math.min(Math.max(1, options?.limit ?? 50), 200);
  const actionsFilter =
    options?.actionsOnly && options.actionsOnly.length > 0
      ? Array.from(new Set(options.actionsOnly.filter((a) => typeof a === 'string' && a.length > 0)))
      : null;

  const whereClause =
    actionsFilter && actionsFilter.length > 0
      ? and(
          eq(aiTxtGenerationLogs.siteId, targetSiteId),
          inArray(aiTxtGenerationLogs.action, actionsFilter)
        )
      : eq(aiTxtGenerationLogs.siteId, targetSiteId);

  return db
    .select()
    .from(aiTxtGenerationLogs)
    .where(whereClause)
    .orderBy(desc(aiTxtGenerationLogs.createdAt), desc(aiTxtGenerationLogs.id))
    .limit(limit);
}

export async function getAiTxtLogById(
  id: number,
  siteId: string = DEFAULT_AI_TXT_SITE_ID
): Promise<AiTxtGenerationLogRow | null> {
  const targetSiteId = normalizeSiteId(siteId);
  const rows = await db
    .select()
    .from(aiTxtGenerationLogs)
    .where(and(eq(aiTxtGenerationLogs.id, id), eq(aiTxtGenerationLogs.siteId, targetSiteId)))
    .limit(1);

  return rows[0] ?? null;
}
