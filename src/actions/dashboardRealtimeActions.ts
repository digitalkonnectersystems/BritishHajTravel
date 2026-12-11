'use server';
import { db } from '@/db';
import { enquiries, packages, visaServices, sitePages, blogPosts, activityLogs, notFoundHits, redirectRules } from '@/db/schema';
import { requireAdmin } from '@/lib/requireAdmin';
import { and, count, eq, gte, isNull, sql, desc } from 'drizzle-orm';

const days = 14;
const dayKey = (date:Date) => date.toISOString().slice(0,10);
export async function getDashboardRealtimeAction() {
  await requireAdmin(['admin','content_editor','seo_manager']);
  const earliest = new Date(); earliest.setUTCHours(0,0,0,0); earliest.setUTCDate(earliest.getUTCDate()-days+1);
  const results = await Promise.all([
    db.select({value:count()}).from(enquiries).where(isNull(enquiries.deletedAt)),
    db.select({value:count()}).from(enquiries).where(and(eq(enquiries.status,'new'),isNull(enquiries.deletedAt))),
    db.select({value:count()}).from(packages).where(eq(packages.type,'umrah')),
    db.select({value:count()}).from(packages).where(eq(packages.type,'hajj')),
    db.select({value:count()}).from(visaServices),
    db.select({value:count()}).from(sitePages),
    db.select({value:count()}).from(blogPosts).where(eq(blogPosts.isPublished,true)),
    db.select({value:count()}).from(notFoundHits).where(isNull(notFoundHits.deletedAt)),
    db.select({value:count()}).from(redirectRules).where(and(eq(redirectRules.status,'active'),isNull(redirectRules.deletedAt))),
    db.select({day:sql<string>`DATE_FORMAT(${enquiries.createdAt},'%Y-%m-%d')`,total:count()}).from(enquiries).where(and(gte(enquiries.createdAt,earliest),isNull(enquiries.deletedAt))).groupBy(sql`DATE(${enquiries.createdAt})`),
    db.select({day:sql<string>`DATE_FORMAT(${activityLogs.createdAt},'%Y-%m-%d')`,total:count()}).from(activityLogs).where(and(gte(activityLogs.createdAt,earliest),isNull(activityLogs.deletedAt))).groupBy(sql`DATE(${activityLogs.createdAt})`),
    db.select({ type: enquiries.type, total: count() }).from(enquiries).where(isNull(enquiries.deletedAt)).groupBy(enquiries.type),
  ]);
  const labels=Array.from({length:days},(_,i)=>{const d=new Date(earliest);d.setUTCDate(d.getUTCDate()+i);return dayKey(d)});
  const map=(rows:any[])=>{const r=new Map(rows.map(v=>[v.day,Number(v.total)]));return labels.map(day=>Number(r.get(day)||0));};
  return {refreshedAt:new Date().toISOString(),counts:{enquiries:results[0][0]?.value||0,newEnquiries:results[1][0]?.value||0,umrah:results[2][0]?.value||0,hajj:results[3][0]?.value||0,visas:results[4][0]?.value||0,pages:results[5][0]?.value||0,blogs:results[6][0]?.value||0,brokenPaths:results[7][0]?.value||0,redirects:results[8][0]?.value||0},days:labels,enquiryTrend:map(results[9]),activityTrend:map(results[10]), enquiryTypes:Object.fromEntries((results[11] as {type:string,total:number}[]).map(row=>[row.type,Number(row.total)]))};
}

// Dashboard-only projection: legacy databases can lack optional email-audit columns.
// Never turn query failures into an empty list, which looks like zero actual enquiries.
export async function getDashboardRecentEnquiriesAction() {
  await requireAdmin(['admin']);
  return db.select({
    id: enquiries.id,
    enquiryNumber: enquiries.enquiryNumber,
    fullName: enquiries.fullName,
    phone: enquiries.phone,
    type: enquiries.type,
    status: enquiries.status,
    createdAt: enquiries.createdAt,
  }).from(enquiries).where(isNull(enquiries.deletedAt)).orderBy(desc(enquiries.createdAt)).limit(5);
}
