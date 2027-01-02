'use server';
import { headers } from 'next/headers';
import { db } from '@/db';
import { redirectRules, notFoundHits } from '@/db/schema';
import { requireAdmin } from '@/lib/requireAdmin';
import { and, desc, eq, inArray, isNull, sql } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';
import { logAdminActivityAction } from '@/actions/activityActions';
import { writeBackendLog, databaseErrorCode } from '@/lib/backendLogger';

import {
  validRedirectPath as validLocalPath,
  normalizeRedirectPath as normalizeTrackedPath,
  normalizeRedirectTarget,
  validRedirectRule,
  createsRedirectLoop,
} from '@/lib/redirectPolicy';
import { isOccupiedLivePath, isFinalLiveDestination } from '@/lib/redirectRouting';

function classifyTrafficType(userAgent: string | null | undefined): string {
  const ua = (userAgent || '').trim();
  if (!ua) return 'Unknown Automated Bot';
  if (/googlebot|adsbot-google/i.test(ua)) return 'Googlebot';
  if (/bingbot/i.test(ua)) return 'Bingbot';
  if (
    /bot|crawler|spider|slurp|curl|wget|python|httpx|axios|fetch|headless|puppeteer|playwright|scrapy|semrush|ahrefs|mj12|dotbot|petalbot|bytespider|gptbot|claudebot|lighthouse|monitor|uptime|checker/i.test(
      ua
    )
  ) {
    return 'Unknown Automated Bot';
  }
  return 'human';
}

export async function listRedirectsAction(limitHits = 500) {
  await requireAdmin(['admin', 'content_editor']);
  const safeLimit = Math.min(1000, Math.max(50, Number(limitHits) || 500));
  const [rules, hits, countsRow, topPaths, dailyPaths] = await Promise.all([
    db.select().from(redirectRules).where(isNull(redirectRules.deletedAt)).orderBy(desc(redirectRules.createdAt)),
    db.select().from(notFoundHits).where(isNull(notFoundHits.deletedAt)).orderBy(desc(notFoundHits.lastSeen)).limit(safeLimit),
    db.select({
      total: sql<number>`count(*)`,
      unresolved: sql<number>`sum(case when ${notFoundHits.status} = 'unresolved' then 1 else 0 end)`,
      resolved: sql<number>`sum(case when ${notFoundHits.status} = 'resolved' then 1 else 0 end)`,
      ignored: sql<number>`sum(case when ${notFoundHits.status} = 'ignored' then 1 else 0 end)`,
    }).from(notFoundHits).where(isNull(notFoundHits.deletedAt)),
    db.select().from(notFoundHits).where(isNull(notFoundHits.deletedAt)).orderBy(desc(notFoundHits.hits)).limit(8),
    db.select({ day: sql<string>`date_format(${notFoundHits.lastSeen}, '%Y-%m-%d')`, count: sql<number>`count(*)` }).from(notFoundHits)
      .where(and(isNull(notFoundHits.deletedAt), sql`${notFoundHits.lastSeen} >= UTC_DATE() - INTERVAL 13 DAY`))
      .groupBy(sql`date_format(${notFoundHits.lastSeen}, '%Y-%m-%d')`),
  ]);

  const activeRuleBySource = new Map<string, { id: number; destinationPath: string; httpCode: number }>();
  for (const r of rules) {
    if (r.status === 'active') {
      activeRuleBySource.set(normalizeTrackedPath(r.sourcePath).toLowerCase(), {
        id: r.id,
        destinationPath: r.destinationPath,
        httpCode: r.httpCode,
      });
    }
  }

  const enrichedHits = hits.map(hit => {
    const linked = activeRuleBySource.get(normalizeTrackedPath(hit.requestPath).toLowerCase()) || null;
    return {
      ...hit,
      linkedRedirectTarget: linked?.destinationPath || null,
      linkedRedirectId: linked?.id || null,
    };
  });

  return {
    rules,
    hits: enrichedHits,
    topPaths,
    dailyPaths: dailyPaths.map(row => ({ day: row.day, count: Number(row.count) })),
    renderedAt: Date.now(),
    stats: {
      totalHits: Number(countsRow[0]?.total || 0),
      unresolvedHits: Number(countsRow[0]?.unresolved || 0),
      resolvedHits: Number(countsRow[0]?.resolved || 0),
      ignoredHits: Number(countsRow[0]?.ignored || 0),
    },
  };
}
async function validateRule(sourcePath: string, destinationPath: string, httpCode: number, id?: number) {
  if (!validRedirectRule(sourcePath, destinationPath, httpCode)) return 'Enter a valid internal source path, a distinct internal path or external URL target, and a valid HTTP redirect code (301, 302, 307, or 308).';
  if (await isOccupiedLivePath(sourcePath)) return 'This source belongs to an existing public route. Move or unpublish it first.';
  if (!(await isFinalLiveDestination(destinationPath))) return 'Destination must be a published final URL, not an alias or missing page.';
  const rules = await db.select().from(redirectRules).where(and(eq(redirectRules.status, 'active'), isNull(redirectRules.deletedAt)));
  if (createsRedirectLoop(rules.filter(r => r.id !== id), sourcePath, destinationPath)) return 'Redirect would create an infinite redirect loop. Use a different final URL.';
  return null;
}
async function findRule(id: number) {
  return (await db.select().from(redirectRules).where(and(eq(redirectRules.id, id), isNull(redirectRules.deletedAt))).limit(1))[0];
}
async function syncHit(sourcePath: string, active: boolean) {
  await db.update(notFoundHits).set({ status: active ? 'resolved' : 'unresolved', updatedAt: new Date() })
    .where(and(eq(notFoundHits.requestPath, sourcePath), isNull(notFoundHits.deletedAt)));
}

export async function saveRedirectAction(raw: {id?:number; sourcePath:string; destinationPath:string; httpCode:number; notes?:string}) {
  await requireAdmin(['admin', 'content_editor']);
  if (!raw || typeof raw.sourcePath !== 'string' || typeof raw.destinationPath !== 'string' || (raw.id !== undefined && (!Number.isInteger(raw.id) || raw.id < 1))) return { success: false, error: 'Invalid redirect data.' };
  const sourcePath = normalizeTrackedPath(raw.sourcePath);
  const destinationPath = normalizeRedirectTarget(raw.destinationPath);
  const notes = typeof raw.notes === 'string' && raw.notes.trim() ? raw.notes.trim().slice(0, 500) : null;
  try {
    const previous = raw.id ? await findRule(raw.id) : undefined;
    if (raw.id && !previous) return { success: false, error: 'Redirect rule was not found.' };
    const issue = await validateRule(sourcePath, destinationPath, raw.httpCode, raw.id);
    if (issue) return { success: false, error: issue };
    if (raw.id) {
      await db.update(redirectRules).set({sourcePath,destinationPath,httpCode:raw.httpCode,notes,updatedAt:new Date()}).where(and(eq(redirectRules.id,raw.id),isNull(redirectRules.deletedAt)));
    } else {
      // Match any existing row for this normalized source path (case-insensitive, trailing-slash agnostic)
      const [existing] = await db
        .select({
          id: redirectRules.id,
          sourcePath: redirectRules.sourcePath,
          destinationPath: redirectRules.destinationPath,
          status: redirectRules.status,
          deletedAt: redirectRules.deletedAt,
        })
        .from(redirectRules)
        .where(
          sql`LOWER(COALESCE(NULLIF(TRIM(TRAILING '/' FROM ${redirectRules.sourcePath}), ''), '/')) = ${sourcePath.toLowerCase()}`
        )
        .limit(1);

      if (existing?.deletedAt) {
        await db
          .update(redirectRules)
          .set({ sourcePath, destinationPath, httpCode: raw.httpCode, notes, status: 'active', deletedAt: null, updatedAt: new Date() })
          .where(eq(redirectRules.id, existing.id));
      } else if (existing) {
        const stateLabel = existing.status === 'disabled' ? 'disabled' : 'active';
        return {
          success: false,
          error: `A ${stateLabel} redirect rule already exists for "${existing.sourcePath}" → "${existing.destinationPath}". Edit${existing.status === 'disabled' ? ' or enable' : ''} that rule instead.`,
        };
      } else {
        await db.insert(redirectRules).values({ sourcePath, destinationPath, httpCode: raw.httpCode, notes });
      }
    }
    if (previous && previous.sourcePath !== sourcePath) await syncHit(previous.sourcePath, false);
    await syncHit(sourcePath, previous?.status !== 'disabled');

    await logAdminActivityAction({type:'settings',action:raw.id ? 'Updated Redirect Rule' : 'Created Redirect Rule',details:`${sourcePath} -> ${destinationPath}`});
    revalidatePath('/admin/redirects');
    return {success:true};
  } catch (err) {
    console.error('Redirect save failed', err);
    const code = databaseErrorCode(err);
    await writeBackendLog({ severity: 'error', category: 'Redirects', source: 'redirectActions.saveRedirectAction', message: `Save redirect failed (${code})` });
    if (code === 'ER_DUP_ENTRY') {
      return { success: false, error: `A redirect rule already exists for "${sourcePath}". Edit or enable the existing rule instead.` };
    }
    return { success: false, error: `Could not save redirect (${code || 'DB_ERROR'}). Check Admin → Backend Logs for details.` };
  }
}
export async function disableRedirectAction(id:number) {
  await requireAdmin(['admin','content_editor']);
  if (!Number.isInteger(id) || id<1) return {success:false,error:'Invalid redirect ID.'};
  try {
    const rule = await findRule(id);
    if (!rule) return {success:false,error:'Redirect rule was not found.'};
    await db.update(redirectRules).set({status:'disabled',updatedAt:new Date()}).where(and(eq(redirectRules.id,id),isNull(redirectRules.deletedAt)));
    await syncHit(rule.sourcePath, false);
    await logAdminActivityAction({type:'settings',action:'Disabled Redirect Rule',details:`Redirect rule #${id} disabled`});
    revalidatePath('/admin/redirects');
    return {success:true};
  } catch { return {success:false,error:'Could not disable this redirect.'}; }
}
export async function enableRedirectAction(id:number) {
  await requireAdmin(['admin','content_editor']);
  if (!Number.isInteger(id) || id<1) return {success:false,error:'Invalid redirect ID.'};
  try {
    const [rule] = await db.select().from(redirectRules).where(and(eq(redirectRules.id,id),isNull(redirectRules.deletedAt))).limit(1);
    if (!rule) return {success:false,error:'Redirect rule was not found.'};
    const issue = await validateRule(rule.sourcePath, rule.destinationPath, rule.httpCode, id);
    if (issue) return {success:false,error:issue};
    await db.update(redirectRules).set({status:'active',updatedAt:new Date()}).where(eq(redirectRules.id,id));
    await syncHit(rule.sourcePath, true);
    await logAdminActivityAction({type:'settings',action:'Enabled Redirect Rule',details:`Redirect rule #${id} enabled`});
    revalidatePath('/admin/redirects');
    return {success:true};
  } catch { return {success:false,error:'Could not enable this redirect.'}; }
}
export async function deleteRedirectAction(id:number) {
  await requireAdmin(['admin','content_editor']);
  if (!Number.isInteger(id) || id<1) return {success:false,error:'Invalid redirect ID.'};
  try {
    const rule = await findRule(id);
    if (!rule) return {success:false,error:'Redirect rule was not found.'};
    await db.update(redirectRules).set({status:'disabled',deletedAt:new Date(),updatedAt:new Date()}).where(and(eq(redirectRules.id,id),isNull(redirectRules.deletedAt)));
    await syncHit(rule.sourcePath, false);
    await logAdminActivityAction({type:'settings',action:'Deleted Redirect Rule',details:`Redirect rule #${id} archived`});
    revalidatePath('/admin/redirects');
    return {success:true};
  } catch { return {success:false,error:'Could not delete this redirect.'}; }
}
export async function updateNotFoundHitStatusAction(id:number,status:'unresolved'|'resolved'|'ignored') {
  await requireAdmin(['admin','content_editor']);
  if (!Number.isInteger(id) || id<1 || !['unresolved','resolved','ignored'].includes(status)) return {success:false,error:'Invalid 404 log or status.'};
  try {
    await db.update(notFoundHits).set({status,updatedAt:new Date()}).where(and(eq(notFoundHits.id,id),isNull(notFoundHits.deletedAt)));
    await logAdminActivityAction({type:'settings',action:'Updated 404 Resolution Status',details:`404 record #${id} marked ${status}`});
    revalidatePath('/admin/redirects');
    return {success:true};
  } catch { return {success:false,error:'Could not update the 404 status.'}; }
}
export async function deleteNotFoundHitAction(id:number) {
  await requireAdmin(['admin','content_editor']);
  if (!Number.isInteger(id) || id<1) return {success:false,error:'Invalid 404 log ID.'};
  try {
    await db.update(notFoundHits).set({deletedAt:new Date(),updatedAt:new Date()}).where(and(eq(notFoundHits.id,id),isNull(notFoundHits.deletedAt)));
    await logAdminActivityAction({type:'settings',action:'Archived 404 Record',details:`404 record #${id} archived`});
    revalidatePath('/admin/redirects');
    return {success:true};
  } catch { return {success:false,error:'Could not remove the 404 entry.'}; }
}
export async function lookupRedirect(path:string) {
  if (!validLocalPath(path)) return null;
  const sourcePath = normalizeTrackedPath(path);
  const result=await db.select().from(redirectRules)
    .where(and(eq(redirectRules.sourcePath,sourcePath),eq(redirectRules.status,'active'),isNull(redirectRules.deletedAt))).limit(1);
  const rule = result[0] || null;
  if (rule) {
    db.update(redirectRules)
      .set({ hits: sql`${redirectRules.hits} + 1`, lastHitAt: new Date() })
      .where(eq(redirectRules.id, rule.id))
      .catch(() => {});
  }
  return rule;
}
export async function bulkUpdateNotFoundStatusAction(ids: number[], status: 'unresolved' | 'resolved' | 'ignored') {
  await requireAdmin(['admin', 'content_editor']);
  const validIds = Array.from(new Set(ids.filter((n) => Number.isInteger(n) && n > 0))).slice(0, 500);
  if (!validIds.length || !['unresolved', 'resolved', 'ignored'].includes(status)) return { success: false, error: 'Select valid 404 entries.' };
  try {
    await db.update(notFoundHits).set({ status, updatedAt: new Date() }).where(and(inArray(notFoundHits.id, validIds), isNull(notFoundHits.deletedAt)));
    await logAdminActivityAction({ type: 'settings', action: 'Bulk Updated 404 Status', details: `${validIds.length} 404 records marked ${status}` });
    revalidatePath('/admin/redirects');
    return { success: true };
  } catch { return { success: false, error: 'Could not update 404 entries.' }; }
}

export async function bulkDeleteNotFoundHitsAction(ids: number[]) {
  await requireAdmin(['admin', 'content_editor']);
  const validIds = Array.from(new Set(ids.filter((n) => Number.isInteger(n) && n > 0))).slice(0, 500);
  if (!validIds.length) return { success: false, error: 'Select valid 404 entries.' };
  try {
    await db.update(notFoundHits).set({ deletedAt: new Date(), updatedAt: new Date() }).where(and(inArray(notFoundHits.id, validIds), isNull(notFoundHits.deletedAt)));
    await logAdminActivityAction({ type: 'settings', action: 'Bulk Archived 404 Records', details: `${validIds.length} 404 records archived` });
    revalidatePath('/admin/redirects');
    return { success: true };
  } catch { return { success: false, error: 'Could not archive 404 entries.' }; }
}

export async function recordNotFound(path:string) {
  if (!validLocalPath(path)) return;
  const requestPath = normalizeTrackedPath(path);
  let referer: string | null = null;
  let userAgent: string | null = null;
  try {
    const h = await headers();
    const rawReferer = h.get('referer')?.trim();
    const rawUa = h.get('user-agent')?.trim();
    referer = rawReferer ? rawReferer.slice(0, 1000) : null;
    userAgent = rawUa ? rawUa.slice(0, 500) : null;
  } catch {
    // Outside request context
  }
  const trafficType = classifyTrafficType(userAgent);
  try {
    await db.insert(notFoundHits).values({
      requestPath,
      referer,
      userAgent,
      trafficType,
    }).onDuplicateKeyUpdate({
      set: {
        hits: sql`${notFoundHits.hits} + 1`,
        status: 'unresolved',
        referer: referer ? referer : sql`${notFoundHits.referer}`,
        userAgent: userAgent ? userAgent : sql`${notFoundHits.userAgent}`,
        trafficType,
        deletedAt: null,
        lastSeen: new Date(),
        updatedAt: new Date(),
      },
    });
  } catch (error) { console.error('Unable to record 404 hit:',error); }
}
