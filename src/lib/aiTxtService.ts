/**
 * Server orchestrator for AI.txt Configuration & Management.
 *
 * Uses `generateAiTxtOutput` from `src/lib/aiTxtGenerator.ts` as the single
 * source of truth for preview, publish, validation, sync, and `/ai.txt`.
 */

import { count, eq, and, isNull, ne } from 'drizzle-orm';
import { revalidatePath, updateTag } from 'next/cache';
import { db } from '@/db';
import { blogPosts, destinations, hotels, packages, sitePages, visaServices } from '@/db/schema';
import { getSeoIntelligenceSettings } from '@/actions/pageActions';
import { getSiteEnvironment, resolveCanonicalPublicOrigin } from '@/lib/urlResolver';
import {
  addAiTxtExcludedPath,
  getAiTxtLogById,
  getAiTxtSettingsRow,
  isMissingAiTxtTableError,
  listAiTxtExcludedPaths,
  listAiTxtLogs,
  listAiTxtRules,
  logAiTxtActivity,
  replaceAiTxtExcludedPaths,
  resetAiTxtSettingsRow,
  upsertAiTxtSettingsRow,
  type AiTxtExcludedPathRow,
  type AiTxtGenerationLogRow,
  type AiTxtRuleRow,
  type AiTxtSettingsRow,
} from '@/lib/aiTxtDb';
import {
  compareAiTxtWithRobotsTxt,
  computeContentHash,
  generateAiTxtOutput,
  mergePolicySettings,
  normalizeOptionalHttpUrl,
  sanitizeSingleLine,
  validateAiTxtSyntax,
} from '@/lib/aiTxtGenerator';
import {
  AI_TXT_CONTENT_TYPE_HEADER,
  AI_TXT_DEFAULT_SITE_ID,
  AI_TXT_PUBLIC_CACHE_CONTROL,
  AI_TXT_SPECIFICATIONS,
  AI_TXT_SPECIFICATION_ID,
  AI_TXT_SPECIFICATION_VERSION,
  DEFAULT_CONTENT_TYPE_SETTINGS,
  DEFAULT_POLICY_SETTINGS,
  DEFAULT_SYSTEM_EXCLUDED_PATHS,
  RECOGNIZED_AI_CRAWLERS,
  type AiTxtAdminOverviewResponse,
  type AiTxtContentTypeSetting,
  type AiTxtDetectedModule,
  type AiTxtEndpointInfo,
  type AiTxtExcludedPathDto,
  type AiTxtGenerationOutput,
  type AiTxtLogDto,
  type AiTxtPolicyMode,
  type AiTxtPolicySettings,
  type AiTxtRuleDto,
  type AiTxtRuleType,
  type AiTxtSettingsDto,
  type AiTxtSpecificationId,
  type AiTxtValidationCheck,
  type AiTxtValidationStatus,
} from '@/lib/aiTxtTypes';

const MIGRATION_MESSAGE =
  'AI.txt database tables are not installed yet. Run drizzle/ai_txt_upgrade.sql in your database to enable full persistence.';

function safeJsonParse<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw || typeof raw !== 'string') return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function toIso(d: Date | string | null | undefined): string | null {
  if (!d) return null;
  if (d instanceof Date) return Number.isNaN(d.getTime()) ? null : d.toISOString();
  const parsed = new Date(d);
  return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString();
}

export function mapRuleRow(row: AiTxtRuleRow): AiTxtRuleDto {
  return {
    id: row.id,
    siteId: row.siteId,
    ruleName: row.ruleName,
    ruleType: (row.ruleType as AiTxtRuleType) || 'custom',
    pathPattern: row.pathPattern,
    contentType: row.contentType,
    permission: row.permission === 'disallow' ? 'disallow' : 'allow',
    description: row.description ?? null,
    isActive: Boolean(row.isActive),
    priority: row.priority,
    createdBy: row.createdBy ?? null,
    updatedBy: row.updatedBy ?? null,
    createdAt: toIso(row.createdAt),
    updatedAt: toIso(row.updatedAt),
  };
}

export function mapExcludedRow(row: AiTxtExcludedPathRow): AiTxtExcludedPathDto {
  return {
    id: row.id,
    siteId: row.siteId,
    pathPattern: row.pathPattern,
    reason: row.reason ?? null,
    isSystem: Boolean(row.isSystem),
    createdBy: row.createdBy ?? null,
    createdAt: toIso(row.createdAt),
    updatedAt: toIso(row.updatedAt),
  };
}

export function mapLogRow(row: AiTxtGenerationLogRow): AiTxtLogDto {
  return {
    id: row.id,
    siteId: row.siteId,
    action: row.action,
    result: row.result,
    contentVersion: row.contentVersion,
    contentHash: row.contentHash ?? null,
    fileSizeBytes: row.fileSizeBytes,
    errorMessage: row.errorMessage ?? null,
    userId: row.userId ?? null,
    hasSnapshot: Boolean(row.contentSnapshot && row.contentSnapshot.length > 0),
    createdAt: toIso(row.createdAt),
  };
}

export function invalidateAiTxtCache(): void {
  try {
    revalidatePath('/ai.txt');
  } catch {
    // ignore outside request context
  }
  try {
    updateTag('ai-txt');
  } catch {
    // ignore outside server action context
  }
}

/**
 * Safely auto-populates public website metadata without ever leaking private
 * admin emails, credentials, or internal configuration.
 */
export async function getAutoPopulatedDefaults() {
  const seoSettings = await getSeoIntelligenceSettings().catch(() => null);
  const siteEnvironment = getSiteEnvironment(seoSettings ?? undefined);
  const canonicalOrigin = resolveCanonicalPublicOrigin(seoSettings ?? undefined).replace(/\/+$/, '');

  return {
    siteEnvironment,
    canonicalOrigin,
    websiteName: 'British Hajj Travel',
    websiteDescription:
      'UK-based Hajj, Umrah, and Saudi Visa travel specialist offering guided pilgrimage packages and advice.',
    contentOwner: 'British Hajj Travel',
    privacyPolicyUrl: `${canonicalOrigin}/privacy-policy`,
    termsUrl: `${canonicalOrigin}/terms-and-conditions`,
  };
}

/** Detects real published public content modules in the database. */
export async function detectPublicContentModules(): Promise<AiTxtDetectedModule[]> {
  const safeCount = async (fn: () => Promise<Array<{ total: number }>>): Promise<number> => {
    try {
      const res = await fn();
      return Number(res[0]?.total ?? 0);
    } catch {
      return 0;
    }
  };

  const [pagesCnt, hajjCnt, umrahCnt, visaCnt, guidesCnt, blogCnt, destCnt, hotelsCnt] = await Promise.all([
    safeCount(() =>
      db
        .select({ total: count() })
        .from(sitePages)
        .where(and(eq(sitePages.status, 'published'), isNull(sitePages.guideCategory)))
    ),
    safeCount(() =>
      db.select({ total: count() }).from(packages).where(and(eq(packages.type, 'hajj'), ne(packages.status, 'draft')))
    ),
    safeCount(() =>
      db.select({ total: count() }).from(packages).where(and(eq(packages.type, 'umrah'), ne(packages.status, 'draft')))
    ),
    safeCount(() => db.select({ total: count() }).from(visaServices).where(eq(visaServices.isPublished, true))),
    safeCount(() =>
      db.select({ total: count() }).from(sitePages).where(and(eq(sitePages.status, 'published'), ne(sitePages.guideCategory, '')))
    ),
    safeCount(() => db.select({ total: count() }).from(blogPosts).where(eq(blogPosts.isPublished, true))),
    safeCount(() => db.select({ total: count() }).from(destinations).where(eq(destinations.status, 'published'))),
    safeCount(() => db.select({ total: count() }).from(hotels).where(eq(hotels.isPublished, true))),
  ]);

  const counts: Record<string, number> = {
    pages: pagesCnt,
    hajj: hajjCnt,
    umrah: umrahCnt,
    visa: visaCnt,
    guides: guidesCnt,
    blog: blogCnt,
    destinations: destCnt,
    hotels: hotelsCnt,
  };

  return DEFAULT_CONTENT_TYPE_SETTINGS.map((ct) => ({
    key: ct.key,
    label: ct.label,
    basePath: ct.basePath,
    publishedCount: counts[ct.key] ?? 0,
    available: (counts[ct.key] ?? 0) > 0 || ['pages', 'hajj', 'umrah', 'visa', 'guides', 'blog'].includes(ct.key),
  }));
}

/** Builds a clean robots.txt snapshot matching src/app/robots.txt/route.ts (read-only). */
async function getRobotsTxtSnapshotForComparison(siteEnvironment: 'staging' | 'production', canonicalOrigin: string): Promise<string> {
  const seoSettings = await getSeoIntelligenceSettings().catch(() => null);
  const isIndexingEnabled = siteEnvironment === 'production' && seoSettings?.siteIndexingEnabled === true;

  if (!isIndexingEnabled) {
    return `# Search engine indexing disabled\nUser-agent: *\nDisallow: /\n`;
  }

  let content = `User-agent: *\nAllow: /\n\nDisallow: /admin/\nDisallow: /api/\n`;
  if (Array.isArray(seoSettings?.additionalDisallowPaths)) {
    for (const p of seoSettings.additionalDisallowPaths) {
      const clean = typeof p === 'string' ? p.trim() : '';
      if (clean && !/[\r\n]/.test(clean) && clean.startsWith('/') && clean !== '/') {
        content += `Disallow: ${clean}\n`;
      }
    }
  }
  content += `\nSitemap: ${canonicalOrigin}/sitemap.xml\n`;
  return content;
}

export function mapSettingsRowToDto(
  row: AiTxtSettingsRow | null,
  defaults: Awaited<ReturnType<typeof getAutoPopulatedDefaults>>
): AiTxtSettingsDto {
  const spec: AiTxtSpecificationId =
    row?.specification === 'ietf-ai-txt-draft' ? 'ietf-ai-txt-draft' : AI_TXT_SPECIFICATION_ID;
  const policyMode: AiTxtPolicyMode = row?.policyMode === 'custom' ? 'custom' : 'spawning';
  const policySettings = mergePolicySettings(
    safeJsonParse<Partial<AiTxtPolicySettings>>(row?.policySettings, DEFAULT_POLICY_SETTINGS)
  );
  const parsedContentTypes = safeJsonParse<AiTxtContentTypeSetting[]>(row?.contentTypeSettings, []);
  const contentTypeSettings =
    Array.isArray(parsedContentTypes) && parsedContentTypes.length > 0
      ? parsedContentTypes
      : DEFAULT_CONTENT_TYPE_SETTINGS;

  const validationStatus: AiTxtValidationStatus =
    row?.validationStatus === 'pass' ||
    row?.validationStatus === 'warning' ||
    row?.validationStatus === 'failed'
      ? row.validationStatus
      : 'not_validated';

  const validationErrors = safeJsonParse<AiTxtValidationCheck[]>(row?.validationErrors, []);

  return {
    siteId: row?.siteId ?? AI_TXT_DEFAULT_SITE_ID,
    enabled: Boolean(row?.enabled ?? false),
    specification: spec,
    specificationVersion: row?.specificationVersion || AI_TXT_SPECIFICATION_VERSION,
    policyMode,
    websiteName: row?.websiteName ?? defaults.websiteName,
    websiteDescription: row?.websiteDescription ?? defaults.websiteDescription,
    contentOwner: row?.contentOwner ?? defaults.contentOwner,
    contactEmail: row?.contactEmail ?? '',
    attribution: row?.attribution ?? '',
    copyrightNotice: row?.copyrightNotice ?? '',
    licensingUrl: row?.licensingUrl ?? '',
    privacyPolicyUrl: row?.privacyPolicyUrl ?? defaults.privacyPolicyUrl,
    termsUrl: row?.termsUrl ?? defaults.termsUrl,
    policySettings,
    contentTypeSettings,
    customContent: row?.customContent ?? '',
    generatedContent: row?.generatedContent ?? '',
    publishedContent: row?.publishedContent ?? '',
    contentHash: row?.contentHash ?? null,
    configurationVersion: row?.configurationVersion ?? 1,
    validationStatus,
    validationErrors: Array.isArray(validationErrors) ? validationErrors : [],
    lastGeneratedAt: toIso(row?.lastGeneratedAt),
    lastPublishedAt: toIso(row?.lastPublishedAt),
    lastSyncedAt: toIso(row?.lastSyncedAt),
    lastValidatedAt: toIso(row?.lastValidatedAt),
    autoRefreshEnabled: row ? Boolean(row.autoRefreshEnabled) : true,
    refreshInterval: row?.refreshInterval ?? 300,
    createdBy: row?.createdBy ?? null,
    updatedBy: row?.updatedBy ?? null,
    createdAt: toIso(row?.createdAt),
    updatedAt: toIso(row?.updatedAt),
  };
}

function buildGeneratorOutputFromState(
  settings: AiTxtSettingsDto,
  rules: AiTxtRuleDto[],
  excludedPaths: AiTxtExcludedPathDto[],
  canonicalOrigin: string
): AiTxtGenerationOutput {
  return generateAiTxtOutput({
    enabled: settings.enabled,
    specification: settings.specification,
    specificationVersion: settings.specificationVersion,
    policyMode: settings.policyMode,
    websiteName: settings.websiteName,
    websiteDescription: settings.websiteDescription,
    canonicalOrigin,
    contentOwner: settings.contentOwner,
    contactEmail: settings.contactEmail,
    attribution: settings.attribution,
    copyrightNotice: settings.copyrightNotice,
    licensingUrl: settings.licensingUrl,
    privacyPolicyUrl: settings.privacyPolicyUrl,
    termsUrl: settings.termsUrl,
    policySettings: settings.policySettings,
    contentTypeSettings: settings.contentTypeSettings,
    rules,
    excludedPaths,
    customContent: settings.customContent,
  });
}

function buildEndpointInfo(
  settings: AiTxtSettingsDto,
  generated: AiTxtGenerationOutput,
  siteEnvironment: 'staging' | 'production',
  canonicalOrigin: string
): AiTxtEndpointInfo {
  const isPublished = Boolean(settings.publishedContent && settings.publishedContent.trim().length > 0);
  const publishedHash = isPublished ? computeContentHash(settings.publishedContent) : null;
  const hasUnpublishedChanges = isPublished
    ? publishedHash !== generated.stats.contentHash
    : settings.enabled;
  const servesStatus: 200 | 404 = settings.enabled && isPublished ? 200 : 404;

  return {
    siteEnvironment,
    canonicalOrigin,
    publicUrl: `${canonicalOrigin}/ai.txt`,
    contentType: AI_TXT_CONTENT_TYPE_HEADER,
    isPublished,
    hasUnpublishedChanges,
    servesStatus,
    cacheControl: AI_TXT_PUBLIC_CACHE_CONTROL,
  };
}

/**
 * Full read-only admin overview. NEVER writes to the database.
 */
export async function getAiTxtAdminOverview(): Promise<AiTxtAdminOverviewResponse> {
  const defaults = await getAutoPopulatedDefaults();
  const detectedModules = await detectPublicContentModules();

  let row: AiTxtSettingsRow | null = null;
  let rules: AiTxtRuleDto[] = [];
  let excludedPaths: AiTxtExcludedPathDto[] = [];
  let recentLogs: AiTxtLogDto[] = [];
  let migrationRequired = false;

  try {
    const [settingsRow, ruleRows, excludedRows, logRows] = await Promise.all([
      getAiTxtSettingsRow(AI_TXT_DEFAULT_SITE_ID),
      listAiTxtRules(AI_TXT_DEFAULT_SITE_ID, { includeInactive: true }),
      listAiTxtExcludedPaths(AI_TXT_DEFAULT_SITE_ID),
      listAiTxtLogs(AI_TXT_DEFAULT_SITE_ID, { limit: 20 }),
    ]);
    row = settingsRow;
    rules = ruleRows.map(mapRuleRow);
    excludedPaths =
      excludedRows.length > 0
        ? excludedRows.map(mapExcludedRow)
        : DEFAULT_SYSTEM_EXCLUDED_PATHS.map((p, i) => ({
            id: -(i + 1),
            siteId: AI_TXT_DEFAULT_SITE_ID,
            pathPattern: p.pathPattern,
            reason: p.reason,
            isSystem: true,
            createdBy: null,
            createdAt: null,
            updatedAt: null,
          }));
    recentLogs = logRows.map(mapLogRow);
  } catch (err) {
    if (isMissingAiTxtTableError(err)) {
      migrationRequired = true;
      excludedPaths = DEFAULT_SYSTEM_EXCLUDED_PATHS.map((p, i) => ({
        id: -(i + 1),
        siteId: AI_TXT_DEFAULT_SITE_ID,
        pathPattern: p.pathPattern,
        reason: p.reason,
        isSystem: true,
        createdBy: null,
        createdAt: null,
        updatedAt: null,
      }));
    } else {
      throw err;
    }
  }

  const settings = mapSettingsRowToDto(row, defaults);
  const generated = buildGeneratorOutputFromState(settings, rules, excludedPaths, defaults.canonicalOrigin);
  if (!settings.generatedContent) {
    settings.generatedContent = generated.content;
  }

  const robotsTxt = await getRobotsTxtSnapshotForComparison(defaults.siteEnvironment, defaults.canonicalOrigin);
  const robotsComparison = compareAiTxtWithRobotsTxt(robotsTxt, settings.policySettings);
  const endpoint = buildEndpointInfo(settings, generated, defaults.siteEnvironment, defaults.canonicalOrigin);

  return {
    success: true,
    migrationRequired,
    ...(migrationRequired ? { migrationMessage: MIGRATION_MESSAGE } : {}),
    settings,
    rules,
    excludedPaths,
    stats: generated.stats,
    conflicts: generated.conflicts,
    unsupportedNotices: generated.unsupportedNotices,
    crawlers: RECOGNIZED_AI_CRAWLERS,
    robotsComparison,
    robotsTxtAvailable: Boolean(robotsTxt),
    detectedModules,
    endpoint,
    recentLogs,
    specifications: AI_TXT_SPECIFICATIONS,
    autoPopulatedDefaults: {
      websiteName: defaults.websiteName,
      websiteDescription: defaults.websiteDescription,
      contentOwner: defaults.contentOwner,
      canonicalOrigin: defaults.canonicalOrigin,
      privacyPolicyUrl: defaults.privacyPolicyUrl,
      termsUrl: defaults.termsUrl,
    },
  };
}

/**
 * Generates a live draft preview from unsaved editor payload without writing to DB.
 */
export async function generateDraftPreview(payload: Record<string, unknown>) {
  const defaults = await getAutoPopulatedDefaults();
  let rules: AiTxtRuleDto[] = [];
  let excludedPaths: AiTxtExcludedPathDto[] = [];
  let currentSettings: AiTxtSettingsDto;

  try {
    const [row, ruleRows, exclRows] = await Promise.all([
      getAiTxtSettingsRow(AI_TXT_DEFAULT_SITE_ID),
      listAiTxtRules(AI_TXT_DEFAULT_SITE_ID, { includeInactive: true }),
      listAiTxtExcludedPaths(AI_TXT_DEFAULT_SITE_ID),
    ]);
    currentSettings = mapSettingsRowToDto(row, defaults);
    rules = ruleRows.map(mapRuleRow);
    excludedPaths =
      exclRows.length > 0
        ? exclRows.map(mapExcludedRow)
        : DEFAULT_SYSTEM_EXCLUDED_PATHS.map((p, i) => ({
            id: -(i + 1),
            siteId: AI_TXT_DEFAULT_SITE_ID,
            pathPattern: p.pathPattern,
            reason: p.reason,
            isSystem: true,
            createdBy: null,
            createdAt: null,
            updatedAt: null,
          }));
  } catch (err) {
    if (isMissingAiTxtTableError(err)) {
      currentSettings = mapSettingsRowToDto(null, defaults);
      excludedPaths = DEFAULT_SYSTEM_EXCLUDED_PATHS.map((p, i) => ({
        id: -(i + 1),
        siteId: AI_TXT_DEFAULT_SITE_ID,
        pathPattern: p.pathPattern,
        reason: p.reason,
        isSystem: true,
        createdBy: null,
        createdAt: null,
        updatedAt: null,
      }));
    } else {
      throw err;
    }
  }

  const merged: AiTxtSettingsDto = {
    ...currentSettings,
    enabled: typeof payload.enabled === 'boolean' ? payload.enabled : currentSettings.enabled,
    specification:
      payload.specification === 'ietf-ai-txt-draft' || payload.specification === 'spawning-ai-txt'
        ? payload.specification
        : currentSettings.specification,
    policyMode:
      payload.policyMode === 'custom' || payload.policyMode === 'spawning'
        ? payload.policyMode
        : currentSettings.policyMode,
    websiteName: typeof payload.websiteName === 'string' ? payload.websiteName : currentSettings.websiteName,
    websiteDescription:
      typeof payload.websiteDescription === 'string' ? payload.websiteDescription : currentSettings.websiteDescription,
    contentOwner: typeof payload.contentOwner === 'string' ? payload.contentOwner : currentSettings.contentOwner,
    contactEmail: typeof payload.contactEmail === 'string' ? payload.contactEmail : currentSettings.contactEmail,
    attribution: typeof payload.attribution === 'string' ? payload.attribution : currentSettings.attribution,
    copyrightNotice:
      typeof payload.copyrightNotice === 'string' ? payload.copyrightNotice : currentSettings.copyrightNotice,
    licensingUrl: typeof payload.licensingUrl === 'string' ? payload.licensingUrl : currentSettings.licensingUrl,
    privacyPolicyUrl:
      typeof payload.privacyPolicyUrl === 'string' ? payload.privacyPolicyUrl : currentSettings.privacyPolicyUrl,
    termsUrl: typeof payload.termsUrl === 'string' ? payload.termsUrl : currentSettings.termsUrl,
    customContent: typeof payload.customContent === 'string' ? payload.customContent : currentSettings.customContent,
    policySettings: mergePolicySettings({
      ...currentSettings.policySettings,
      ...(payload.policySettings && typeof payload.policySettings === 'object'
        ? (payload.policySettings as Partial<AiTxtPolicySettings>)
        : {}),
    }),
    contentTypeSettings: Array.isArray(payload.contentTypeSettings)
      ? (payload.contentTypeSettings as AiTxtContentTypeSetting[])
      : currentSettings.contentTypeSettings,
  };

  return buildGeneratorOutputFromState(merged, rules, excludedPaths, defaults.canonicalOrigin);
}

/**
 * Ensures default system excluded paths exist when initializing DB records.
 */
async function ensureSystemExcludedPaths(actor: string) {
  const existing = await listAiTxtExcludedPaths(AI_TXT_DEFAULT_SITE_ID);
  if (existing.length > 0) return existing.map(mapExcludedRow);
  const created: AiTxtExcludedPathDto[] = [];
  for (const item of DEFAULT_SYSTEM_EXCLUDED_PATHS) {
    const row = await addAiTxtExcludedPath(
      {
        pathPattern: item.pathPattern,
        reason: item.reason,
        isSystem: true,
        createdBy: actor,
      },
      AI_TXT_DEFAULT_SITE_ID
    );
    created.push(mapExcludedRow(row));
  }
  return created;
}

/**
 * Saves draft/settings to DB and regenerates `generatedContent` (does NOT
 * publish until publish or sync is triggered, unless `enabled` is turned off).
 */
export async function saveAiTxtDraftSettings(payload: Record<string, unknown>, actor: string) {
  const defaults = await getAutoPopulatedDefaults();
  const existingRow = await getAiTxtSettingsRow(AI_TXT_DEFAULT_SITE_ID);
  const existing = mapSettingsRowToDto(existingRow, defaults);

  // Validate optional URLs strictly
  const licensingUrl = normalizeOptionalHttpUrl(payload.licensingUrl ?? existing.licensingUrl);
  const privacyPolicyUrl = normalizeOptionalHttpUrl(payload.privacyPolicyUrl ?? existing.privacyPolicyUrl);
  const termsUrl = normalizeOptionalHttpUrl(payload.termsUrl ?? existing.termsUrl);
  if (!licensingUrl.valid) throw new Error('Invalid Licensing URL. Must start with http:// or https://.');
  if (!privacyPolicyUrl.valid) throw new Error('Invalid Privacy Policy URL. Must start with http:// or https://.');
  if (!termsUrl.valid) throw new Error('Invalid Terms URL. Must start with http:// or https://.');

  const refreshInterval =
    payload.refreshInterval !== undefined
      ? Math.min(3600, Math.max(30, Math.round(Number(payload.refreshInterval) || 300)))
      : existing.refreshInterval;

  const excludedPaths = await ensureSystemExcludedPaths(actor);
  const rules = (await listAiTxtRules(AI_TXT_DEFAULT_SITE_ID, { includeInactive: true })).map(mapRuleRow);

  const nextDto: AiTxtSettingsDto = {
    ...existing,
    enabled: typeof payload.enabled === 'boolean' ? payload.enabled : existing.enabled,
    specification:
      payload.specification === 'ietf-ai-txt-draft' || payload.specification === 'spawning-ai-txt'
        ? payload.specification
        : existing.specification,
    policyMode:
      payload.policyMode === 'custom' || payload.policyMode === 'spawning'
        ? payload.policyMode
        : existing.policyMode,
    websiteName: sanitizeSingleLine(payload.websiteName ?? existing.websiteName, 160),
    websiteDescription: sanitizeSingleLine(payload.websiteDescription ?? existing.websiteDescription, 400),
    contentOwner: sanitizeSingleLine(payload.contentOwner ?? existing.contentOwner, 160),
    contactEmail: sanitizeSingleLine(payload.contactEmail ?? existing.contactEmail, 160),
    attribution: sanitizeSingleLine(payload.attribution ?? existing.attribution, 400),
    copyrightNotice: sanitizeSingleLine(payload.copyrightNotice ?? existing.copyrightNotice, 400),
    licensingUrl: licensingUrl.value,
    privacyPolicyUrl: privacyPolicyUrl.value,
    termsUrl: termsUrl.value,
    policySettings: mergePolicySettings({
      ...existing.policySettings,
      ...(payload.policySettings && typeof payload.policySettings === 'object'
        ? (payload.policySettings as Partial<AiTxtPolicySettings>)
        : {}),
    }),
    contentTypeSettings: Array.isArray(payload.contentTypeSettings)
      ? (payload.contentTypeSettings as AiTxtContentTypeSetting[])
      : existing.contentTypeSettings,
    customContent:
      typeof payload.customContent === 'string'
        ? payload.customContent.replace(/\0/g, '').slice(0, 10000)
        : existing.customContent,
    autoRefreshEnabled:
      typeof payload.autoRefreshEnabled === 'boolean' ? payload.autoRefreshEnabled : existing.autoRefreshEnabled,
    refreshInterval,
  };

  const generated = buildGeneratorOutputFromState(nextDto, rules, excludedPaths, defaults.canonicalOrigin);
  const now = new Date();
  const nextVersion = existingRow ? existing.configurationVersion + 1 : 1;

  await upsertAiTxtSettingsRow(
    {
      enabled: nextDto.enabled,
      specification: nextDto.specification,
      specificationVersion: AI_TXT_SPECIFICATION_VERSION,
      policyMode: nextDto.policyMode,
      websiteName: nextDto.websiteName,
      websiteDescription: nextDto.websiteDescription,
      contentOwner: nextDto.contentOwner,
      contactEmail: nextDto.contactEmail,
      attribution: nextDto.attribution,
      copyrightNotice: nextDto.copyrightNotice,
      licensingUrl: nextDto.licensingUrl,
      privacyPolicyUrl: nextDto.privacyPolicyUrl,
      termsUrl: nextDto.termsUrl,
      policySettings: JSON.stringify(nextDto.policySettings),
      contentTypeSettings: JSON.stringify(nextDto.contentTypeSettings),
      customContent: nextDto.customContent,
      generatedContent: generated.content,
      contentHash: generated.stats.contentHash,
      configurationVersion: nextVersion,
      lastGeneratedAt: now,
      autoRefreshEnabled: nextDto.autoRefreshEnabled,
      refreshInterval: nextDto.refreshInterval,
      createdBy: existingRow?.createdBy ?? actor,
      updatedBy: actor,
    },
    AI_TXT_DEFAULT_SITE_ID
  );

  // Turning off enabled immediately invalidates /ai.txt cache so it returns 404
  if (!nextDto.enabled && existing.enabled) {
    invalidateAiTxtCache();
  }

  await logAiTxtActivity(
    {
      action: 'save_draft',
      result: 'success',
      contentVersion: nextVersion,
      contentHash: generated.stats.contentHash,
      fileSizeBytes: generated.stats.utf8Bytes,
      userId: actor,
    },
    AI_TXT_DEFAULT_SITE_ID
  );

  return getAiTxtAdminOverview();
}

/**
 * Publishes the current configuration atomically so `/ai.txt` matches
 * `generatedContent` byte-for-byte.
 */
export async function publishAiTxt(actor: string) {
  const defaults = await getAutoPopulatedDefaults();
  const existingRow = await getAiTxtSettingsRow(AI_TXT_DEFAULT_SITE_ID);
  const existing = mapSettingsRowToDto(existingRow, defaults);
  const excludedPaths = await ensureSystemExcludedPaths(actor);
  const rules = (await listAiTxtRules(AI_TXT_DEFAULT_SITE_ID, { includeInactive: true })).map(mapRuleRow);

  const generated = buildGeneratorOutputFromState(existing, rules, excludedPaths, defaults.canonicalOrigin);
  if (generated.syntaxErrors.length > 0) {
    await logAiTxtActivity(
      {
        action: 'publish',
        result: 'failed',
        contentVersion: existing.configurationVersion,
        contentHash: generated.stats.contentHash,
        fileSizeBytes: generated.stats.utf8Bytes,
        errorMessage: generated.syntaxErrors.join('; '),
        userId: actor,
      },
      AI_TXT_DEFAULT_SITE_ID
    );
    throw new Error(`Cannot publish invalid AI.txt: ${generated.syntaxErrors[0]}`);
  }

  const now = new Date();
  const nextVersion = existingRow ? existing.configurationVersion + 1 : 1;

  await upsertAiTxtSettingsRow(
    {
      enabled: existing.enabled,
      specification: existing.specification,
      specificationVersion: AI_TXT_SPECIFICATION_VERSION,
      policyMode: existing.policyMode,
      websiteName: existing.websiteName,
      websiteDescription: existing.websiteDescription,
      contentOwner: existing.contentOwner,
      contactEmail: existing.contactEmail,
      attribution: existing.attribution,
      copyrightNotice: existing.copyrightNotice,
      licensingUrl: existing.licensingUrl,
      privacyPolicyUrl: existing.privacyPolicyUrl,
      termsUrl: existing.termsUrl,
      policySettings: JSON.stringify(existing.policySettings),
      contentTypeSettings: JSON.stringify(existing.contentTypeSettings),
      customContent: existing.customContent,
      generatedContent: generated.content,
      publishedContent: generated.content,
      contentHash: generated.stats.contentHash,
      configurationVersion: nextVersion,
      lastGeneratedAt: now,
      lastPublishedAt: now,
      lastSyncedAt: now,
      createdBy: existingRow?.createdBy ?? actor,
      updatedBy: actor,
    },
    AI_TXT_DEFAULT_SITE_ID
  );

  await logAiTxtActivity(
    {
      action: 'publish',
      result: 'success',
      contentVersion: nextVersion,
      contentHash: generated.stats.contentHash,
      contentSnapshot: generated.content,
      fileSizeBytes: generated.stats.utf8Bytes,
      userId: actor,
    },
    AI_TXT_DEFAULT_SITE_ID
  );

  invalidateAiTxtCache();
  return getAiTxtAdminOverview();
}

/**
 * Syncs published content if generated output changed from currently published content.
 */
export async function syncAiTxt(actor: string) {
  const defaults = await getAutoPopulatedDefaults();
  const existingRow = await getAiTxtSettingsRow(AI_TXT_DEFAULT_SITE_ID);
  const existing = mapSettingsRowToDto(existingRow, defaults);
  const excludedPaths = await ensureSystemExcludedPaths(actor);
  const rules = (await listAiTxtRules(AI_TXT_DEFAULT_SITE_ID, { includeInactive: true })).map(mapRuleRow);

  const generated = buildGeneratorOutputFromState(existing, rules, excludedPaths, defaults.canonicalOrigin);
  const currentPubHash = existing.publishedContent ? computeContentHash(existing.publishedContent) : null;
  const changed = currentPubHash !== generated.stats.contentHash;
  const now = new Date();

  if (changed) {
    const nextVersion = existingRow ? existing.configurationVersion + 1 : 1;
    await upsertAiTxtSettingsRow(
      {
        generatedContent: generated.content,
        publishedContent: generated.content,
        contentHash: generated.stats.contentHash,
        configurationVersion: nextVersion,
        lastGeneratedAt: now,
        lastSyncedAt: now,
        lastPublishedAt: now,
        updatedBy: actor,
      },
      AI_TXT_DEFAULT_SITE_ID
    );
    await logAiTxtActivity(
      {
        action: 'sync',
        result: 'success',
        contentVersion: nextVersion,
        contentHash: generated.stats.contentHash,
        contentSnapshot: generated.content,
        fileSizeBytes: generated.stats.utf8Bytes,
        userId: actor,
      },
      AI_TXT_DEFAULT_SITE_ID
    );
    invalidateAiTxtCache();
  } else {
    await upsertAiTxtSettingsRow({ lastSyncedAt: now, updatedBy: actor }, AI_TXT_DEFAULT_SITE_ID);
    await logAiTxtActivity(
      {
        action: 'sync',
        result: 'unchanged',
        contentVersion: existing.configurationVersion,
        contentHash: generated.stats.contentHash,
        fileSizeBytes: generated.stats.utf8Bytes,
        userId: actor,
      },
      AI_TXT_DEFAULT_SITE_ID
    );
  }

  return { changed, overview: await getAiTxtAdminOverview() };
}

/**
 * Resets AI.txt settings and excluded paths back to safe defaults (disabled).
 */
export async function resetAiTxtToDefaults(actor: string) {
  const defaults = await getAutoPopulatedDefaults();
  await resetAiTxtSettingsRow(
    {
      websiteName: defaults.websiteName,
      websiteDescription: defaults.websiteDescription,
      contentOwner: defaults.contentOwner,
      privacyPolicyUrl: defaults.privacyPolicyUrl,
      termsUrl: defaults.termsUrl,
      policySettings: JSON.stringify(DEFAULT_POLICY_SETTINGS),
      contentTypeSettings: JSON.stringify(DEFAULT_CONTENT_TYPE_SETTINGS),
    },
    AI_TXT_DEFAULT_SITE_ID,
    actor
  );

  await replaceAiTxtExcludedPaths(
    DEFAULT_SYSTEM_EXCLUDED_PATHS.map((p) => ({
      pathPattern: p.pathPattern,
      reason: p.reason,
      isSystem: true,
      createdBy: actor,
    })),
    AI_TXT_DEFAULT_SITE_ID
  );

  await logAiTxtActivity(
    {
      action: 'reset',
      result: 'success',
      contentVersion: 1,
      userId: actor,
    },
    AI_TXT_DEFAULT_SITE_ID
  );

  invalidateAiTxtCache();
  return getAiTxtAdminOverview();
}

/**
 * Restores a previously logged published snapshot as draft & published content.
 */
export async function restoreAiTxtVersion(logId: number, actor: string) {
  const logRow = await getAiTxtLogById(logId, AI_TXT_DEFAULT_SITE_ID);
  if (!logRow) {
    throw new Error('History entry not found.');
  }
  if (!logRow.contentSnapshot) {
    throw new Error('Selected history entry does not contain a restorable content snapshot.');
  }

  const syntaxErrors = validateAiTxtSyntax(logRow.contentSnapshot);
  if (syntaxErrors.length > 0) {
    throw new Error(`Snapshot failed syntax validation: ${syntaxErrors[0]}`);
  }

  const existing = await getAiTxtSettingsRow(AI_TXT_DEFAULT_SITE_ID);
  const nextVersion = existing ? existing.configurationVersion + 1 : 1;
  const hash = computeContentHash(logRow.contentSnapshot);
  const now = new Date();

  await upsertAiTxtSettingsRow(
    {
      generatedContent: logRow.contentSnapshot,
      publishedContent: logRow.contentSnapshot,
      contentHash: hash,
      configurationVersion: nextVersion,
      lastGeneratedAt: now,
      lastPublishedAt: now,
      lastSyncedAt: now,
      updatedBy: actor,
    },
    AI_TXT_DEFAULT_SITE_ID
  );

  await logAiTxtActivity(
    {
      action: 'restore',
      result: 'success',
      contentVersion: nextVersion,
      contentHash: hash,
      contentSnapshot: logRow.contentSnapshot,
      fileSizeBytes: Buffer.byteLength(logRow.contentSnapshot, 'utf8'),
      userId: actor,
    },
    AI_TXT_DEFAULT_SITE_ID
  );

  invalidateAiTxtCache();
  return getAiTxtAdminOverview();
}

/**
 * SSRF-safe syntax & live endpoint validator.
 * Uses ONLY the trusted canonical origin resolved from `src/lib/urlResolver.ts`
 * (never arbitrary Host headers or user-supplied URLs).
 */
export async function validateAiTxtConfiguration(actor: string) {
  const defaults = await getAutoPopulatedDefaults();
  const row = await getAiTxtSettingsRow(AI_TXT_DEFAULT_SITE_ID);
  const settings = mapSettingsRowToDto(row, defaults);
  const excludedRows = await listAiTxtExcludedPaths(AI_TXT_DEFAULT_SITE_ID);
  const excludedPaths =
    excludedRows.length > 0
      ? excludedRows.map(mapExcludedRow)
      : DEFAULT_SYSTEM_EXCLUDED_PATHS.map((p, i) => ({
          id: -(i + 1),
          siteId: AI_TXT_DEFAULT_SITE_ID,
          pathPattern: p.pathPattern,
          reason: p.reason,
          isSystem: true,
          createdBy: null,
          createdAt: null,
          updatedAt: null,
        }));
  const rules = (await listAiTxtRules(AI_TXT_DEFAULT_SITE_ID, { includeInactive: true })).map(mapRuleRow);
  const generated = buildGeneratorOutputFromState(settings, rules, excludedPaths, defaults.canonicalOrigin);

  const checks: AiTxtValidationCheck[] = [];

  // 1. Syntax check
  checks.push({
    id: 'syntax',
    label: 'Syntax Validation',
    status: generated.syntaxErrors.length === 0 ? 'PASS' : 'FAILED',
    message:
      generated.syntaxErrors.length === 0
        ? 'Generated AI.txt passes directive and formatting checks.'
        : generated.syntaxErrors[0],
    details: generated.syntaxErrors.length > 1 ? generated.syntaxErrors.join('\n') : undefined,
  });

  // 2. Conflict check
  const errorConflicts = generated.conflicts.filter((c) => c.severity === 'error');
  const warnConflicts = generated.conflicts.filter((c) => c.severity === 'warning');
  checks.push({
    id: 'conflicts',
    label: 'Rule Conflicts & Duplicates',
    status: errorConflicts.length > 0 ? 'FAILED' : warnConflicts.length > 0 ? 'WARNING' : 'PASS',
    message:
      errorConflicts.length > 0
        ? `${errorConflicts.length} contradictory rule conflict(s) detected.`
        : warnConflicts.length > 0
          ? `${warnConflicts.length} duplicate or overlapping rule warning(s).`
          : 'No rule conflicts or duplicates detected.',
  });

  // 3. Publish sync check
  const isPublished = Boolean(settings.publishedContent && settings.publishedContent.trim().length > 0);
  const pubHash = isPublished ? computeContentHash(settings.publishedContent) : null;
  if (!settings.enabled) {
    checks.push({
      id: 'sync_state',
      label: 'Published Sync State',
      status: 'NOT_APPLICABLE',
      message: 'AI.txt is currently disabled.',
    });
  } else if (!isPublished) {
    checks.push({
      id: 'sync_state',
      label: 'Published Sync State',
      status: 'WARNING',
      message: 'AI.txt is enabled but has not been published yet. Click Publish / Sync to serve it.',
    });
  } else if (pubHash !== generated.stats.contentHash) {
    checks.push({
      id: 'sync_state',
      label: 'Published Sync State',
      status: 'WARNING',
      message: 'Draft configuration differs from currently published /ai.txt output.',
    });
  } else {
    checks.push({
      id: 'sync_state',
      label: 'Published Sync State',
      status: 'PASS',
      message: 'Published output matches current configuration byte-for-byte.',
    });
  }

  // 4. SSRF-safe live endpoint probe (strictly trusted canonical origin)
  const trustedUrl = `${defaults.canonicalOrigin}/ai.txt`;
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 5000);
    let getRes: Response;
    try {
      getRes = await fetch(trustedUrl, {
        method: 'GET',
        redirect: 'manual',
        signal: controller.signal,
        headers: { 'User-Agent': 'BHT-AI-Txt-Validator/1.0' },
        cache: 'no-store',
      });
    } finally {
      clearTimeout(timeout);
    }

    const contentType = getRes.headers.get('content-type') || '';
    if (!settings.enabled) {
      checks.push({
        id: 'endpoint_get',
        label: 'Live Endpoint Status (GET)',
        status: getRes.status === 404 ? 'PASS' : 'WARNING',
        message:
          getRes.status === 404
            ? 'Correctly returns HTTP 404 while disabled.'
            : `Expected HTTP 404 while disabled, received HTTP ${getRes.status}.`,
      });
    } else if (getRes.status === 200) {
      const isPlain = contentType.toLowerCase().includes('text/plain');
      checks.push({
        id: 'endpoint_get',
        label: 'Live Endpoint Status (GET)',
        status: isPlain ? 'PASS' : 'WARNING',
        message: isPlain
          ? `HTTP 200 with Content-Type: ${contentType}`
          : `HTTP 200, but unexpected Content-Type: ${contentType || 'missing'}`,
      });

      const liveBody = await getRes.text();
      const liveHash = computeContentHash(liveBody);
      checks.push({
        id: 'byte_match',
        label: 'Live Content Match',
        status: pubHash && liveHash === pubHash ? 'PASS' : 'WARNING',
        message:
          pubHash && liveHash === pubHash
            ? 'Live /ai.txt matches published output byte-for-byte.'
            : 'Live /ai.txt differs from stored published snapshot (cache may be refreshing).',
      });
    } else {
      checks.push({
        id: 'endpoint_get',
        label: 'Live Endpoint Status (GET)',
        status: 'WARNING',
        message: `Trusted endpoint returned HTTP ${getRes.status}.`,
      });
    }

    // HEAD probe
    const headCtrl = new AbortController();
    const headTimer = setTimeout(() => headCtrl.abort(), 4000);
    try {
      const headRes = await fetch(trustedUrl, {
        method: 'HEAD',
        redirect: 'manual',
        signal: headCtrl.signal,
        headers: { 'User-Agent': 'BHT-AI-Txt-Validator/1.0' },
        cache: 'no-store',
      });
      checks.push({
        id: 'endpoint_head',
        label: 'Live Endpoint Status (HEAD)',
        status: headRes.status === getRes.status ? 'PASS' : 'WARNING',
        message: `HEAD returned HTTP ${headRes.status}.`,
      });
    } finally {
      clearTimeout(headTimer);
    }
  } catch {
    checks.push({
      id: 'endpoint_get',
      label: 'Live Endpoint Reachability',
      status: 'NOT_APPLICABLE',
      message: `Unable to reach ${trustedUrl} from this runtime environment (network unreachable or local staging).`,
    });
  }

  const hasFailed = checks.some((c) => c.status === 'FAILED');
  const hasWarn = checks.some((c) => c.status === 'WARNING');
  const overallStatus: AiTxtValidationStatus = hasFailed ? 'failed' : hasWarn ? 'warning' : 'pass';
  const now = new Date();

  await upsertAiTxtSettingsRow(
    {
      validationStatus: overallStatus,
      validationErrors: JSON.stringify(checks),
      lastValidatedAt: now,
      updatedBy: actor,
    },
    AI_TXT_DEFAULT_SITE_ID
  );

  await logAiTxtActivity(
    {
      action: 'validate',
      result: overallStatus,
      contentVersion: settings.configurationVersion,
      contentHash: generated.stats.contentHash,
      fileSizeBytes: generated.stats.utf8Bytes,
      userId: actor,
    },
    AI_TXT_DEFAULT_SITE_ID
  );

  return {
    success: true,
    validationStatus: overallStatus,
    checks,
    validatedAt: now.toISOString(),
    trustedUrl,
  };
}

/**
 * Fetches published AI.txt payload for the public `/ai.txt` route.
 * Returns null if disabled, unpublished, or table is missing.
 */
export async function getPublishedAiTxtForPublicRoute(): Promise<{
  content: string;
  contentHash: string;
  utf8Bytes: number;
} | null> {
  try {
    const row = await getAiTxtSettingsRow(AI_TXT_DEFAULT_SITE_ID);
    if (!row || !row.enabled) return null;
    const content = row.publishedContent;
    if (!content || !content.trim()) return null;
    const contentHash = computeContentHash(content);
    return {
      content,
      contentHash,
      utf8Bytes: Buffer.byteLength(content, 'utf8'),
    };
  } catch (err) {
    if (isMissingAiTxtTableError(err)) return null;
    throw err;
  }
}
