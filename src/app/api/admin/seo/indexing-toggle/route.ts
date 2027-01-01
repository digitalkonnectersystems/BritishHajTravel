import { NextRequest, NextResponse } from 'next/server';
import { eq } from 'drizzle-orm';
import { revalidatePath, revalidateTag } from 'next/cache';
import { db } from '@/db';
import { sitemapConfigs, siteSettings } from '@/db/schema';
import { getCurrentSession } from '@/lib/auth';
import { getDefaultSeoIntelligence } from '@/actions/pageActions';
import { setSeoIntelligenceMemoryCache } from '@/lib/seoIntelligenceCache';
import { getLlmsTxtConfig, invalidateLlmsTxtCache, saveLlmsTxtConfig } from '@/lib/llmsTxt';
import {
  getAiTxtSettingsRow,
  isMissingAiTxtTableError,
  upsertAiTxtSettingsRow,
} from '@/lib/aiTxtDb';
import {
  invalidateAiTxtCache,
  publishAiTxt,
} from '@/lib/aiTxtService';
import { AI_TXT_ADMIN_ROLES, AI_TXT_DEFAULT_SITE_ID } from '@/lib/aiTxtTypes';

function safeJsonParse<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw || typeof raw !== 'string') return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export async function POST(request: NextRequest) {
  const session = await getCurrentSession();
  if (!session) {
    return NextResponse.json({ success: false, error: 'Authentication required' }, { status: 401 });
  }
  if (!AI_TXT_ADMIN_ROLES.includes(session.role as (typeof AI_TXT_ADMIN_ROLES)[number])) {
    return NextResponse.json({ success: false, error: 'Forbidden: insufficient role permissions' }, { status: 403 });
  }

  try {
    const body = await request.json().catch(() => null);
    const rawFlag =
      typeof body?.allowIndexing === 'boolean'
        ? body.allowIndexing
        : typeof body?.siteIndexingEnabled === 'boolean'
          ? body.siteIndexingEnabled
          : null;

    if (rawFlag === null) {
      return NextResponse.json(
        { success: false, error: 'Boolean field "allowIndexing" is required.' },
        { status: 400 }
      );
    }

    const allowIndexing = rawFlag;
    const actor = session.email || String(session.userId);

    // 1. Update seo_intelligence.siteIndexingEnabled (preserving all other fields)
    const defaults = await getDefaultSeoIntelligence();
    const seoRows = await db
      .select()
      .from(siteSettings)
      .where(eq(siteSettings.key, 'seo_intelligence'))
      .limit(1);
    const existingSeo = seoRows.length > 0 ? safeJsonParse<Record<string, unknown>>(seoRows[0].value, {}) : {};
    const nextSeo = {
      ...defaults,
      ...existingSeo,
      siteIndexingEnabled: allowIndexing,
    };
    const nextSeoJson = JSON.stringify(nextSeo);
    if (seoRows.length > 0) {
      await db
        .update(siteSettings)
        .set({ value: nextSeoJson, updatedAt: new Date() })
        .where(eq(siteSettings.key, 'seo_intelligence'));
    } else {
      await db.insert(siteSettings).values({ key: 'seo_intelligence', value: nextSeoJson });
    }

    setSeoIntelligenceMemoryCache(nextSeo);

    try {
      revalidateTag('seo-intelligence', { expire: 0 });
    } catch {
      // ignore outside request context
    }
    try {
      revalidatePath('/', 'layout');
      revalidatePath('/robots.txt');
      revalidatePath('/sitemap.xml');
    } catch {
      // ignore outside request context
    }

    const warnings: string[] = [];
    let partialFailure = false;

    // 2. Sync sitemap_configs global row if present
    let sitemapEnabled = false;
    let sitemapError: string | undefined;
    try {
      const globalSitemapRows = await db
        .select({ id: sitemapConfigs.id, includeInSitemap: sitemapConfigs.includeInSitemap })
        .from(sitemapConfigs)
        .where(eq(sitemapConfigs.contentType, 'global'))
        .limit(1);
      if (globalSitemapRows.length > 0) {
        sitemapEnabled = Boolean(globalSitemapRows[0].includeInSitemap);
        await db
          .update(sitemapConfigs)
          .set({ includeInSitemap: allowIndexing, updatedAt: new Date() })
          .where(eq(sitemapConfigs.id, globalSitemapRows[0].id));
      } else {
        await db.insert(sitemapConfigs).values({
          contentType: 'global',
          includeInSitemap: allowIndexing,
        });
      }
      sitemapEnabled = allowIndexing;
    } catch (err) {
      console.warn('[indexing-toggle] sitemap_configs sync skipped:', err);
      partialFailure = true;
      sitemapError = err instanceof Error ? err.message : 'Failed to update sitemap configuration.';
      warnings.push(`Sitemap configuration sync failed: ${sitemapError}`);
    }

    // 3. Update LLMs.txt enabled state
    let llmsEnabled = false;
    let llmsError: string | undefined;
    try {
      const existingLlms = await getLlmsTxtConfig();
      llmsEnabled = existingLlms.enabled;
      const updatedLlms = await saveLlmsTxtConfig({ enabled: allowIndexing });
      llmsEnabled = updatedLlms.enabled;
      invalidateLlmsTxtCache();
      try {
        revalidateTag('llms-txt', { expire: 0 });
        revalidatePath('/llms.txt');
      } catch {
        // ignore outside request context
      }
    } catch (err) {
      console.error('[indexing-toggle] llms_txt sync failed:', err);
      partialFailure = true;
      llmsError = err instanceof Error ? err.message : 'Failed to update LLMs.txt configuration.';
      warnings.push(`LLMs.txt sync failed: ${llmsError}`);
    }

    // 4. Update AI.txt enabled state (gracefully handle unmigrated tables)
    let aiEnabled = false;
    let aiMigrationRequired = false;
    let aiError: string | undefined;
    try {
      const existingAi = await getAiTxtSettingsRow(AI_TXT_DEFAULT_SITE_ID);
      const previousAiEnabled = existingAi ? Boolean(existingAi.enabled) : false;
      aiEnabled = previousAiEnabled;

      await upsertAiTxtSettingsRow(
        {
          enabled: allowIndexing,
          updatedBy: actor,
        },
        AI_TXT_DEFAULT_SITE_ID
      );
      aiEnabled = allowIndexing;

      if (allowIndexing && (!existingAi || !existingAi.publishedContent?.trim())) {
        try {
          await publishAiTxt(actor);
        } catch (publishErr) {
          console.error('[indexing-toggle] ai_txt publish failed, rolling back enabled state:', publishErr);
          try {
            await upsertAiTxtSettingsRow(
              {
                enabled: previousAiEnabled,
                updatedBy: actor,
              },
              AI_TXT_DEFAULT_SITE_ID
            );
          } catch (rollbackErr) {
            console.error('[indexing-toggle] ai_txt rollback failed:', rollbackErr);
          }
          invalidateAiTxtCache();
          aiEnabled = previousAiEnabled;
          partialFailure = true;
          aiError = publishErr instanceof Error ? publishErr.message : 'Failed to publish AI.txt.';
          warnings.push(`AI.txt publish failed (rolled back): ${aiError}`);
        }
      } else {
        invalidateAiTxtCache();
      }

      try {
        revalidateTag('ai-txt', { expire: 0 });
        revalidatePath('/ai.txt');
      } catch {
        // ignore outside request context
      }
    } catch (err) {
      if (isMissingAiTxtTableError(err)) {
        aiMigrationRequired = true;
        aiEnabled = false;
      } else {
        console.error('[indexing-toggle] ai_txt sync failed:', err);
        partialFailure = true;
        aiError = err instanceof Error ? err.message : 'Failed to update AI.txt configuration.';
        warnings.push(`AI.txt sync failed: ${aiError}`);
      }
    }

    return NextResponse.json({
      success: true,
      allowIndexing,
      siteIndexingEnabled: allowIndexing,
      partialFailure,
      warnings,
      sitemap: {
        enabled: sitemapEnabled,
        ...(sitemapError ? { error: sitemapError } : {}),
      },
      robots: { enabled: allowIndexing },
      llmsTxt: {
        enabled: llmsEnabled,
        ...(llmsError ? { error: llmsError } : {}),
      },
      aiTxt: {
        enabled: aiEnabled,
        ...(aiMigrationRequired ? { migrationRequired: true } : {}),
        ...(aiError ? { error: aiError } : {}),
      },
    });
  } catch (error) {
    console.error('[api/admin/seo/indexing-toggle] POST failed:', error);
    return NextResponse.json(
      { success: false, error: 'Failed to update master indexing toggle.' },
      { status: 500 }
    );
  }
}
