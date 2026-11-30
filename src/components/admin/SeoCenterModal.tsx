'use client';

import { useState, useEffect, useRef } from 'react';
import {
  X,
  Sparkles,
  CheckCircle2,
  AlertTriangle,
  RefreshCw,
  Eye,
  Save,
  Search,
  Image as ImageIcon,
  Zap,
  MessageSquare,
  FileCode,
  Sliders,
  BarChart3,
  Globe,
  Monitor,
  Smartphone,
  Plus,
  Loader2,
} from 'lucide-react';
import { getSeoIntelligenceSettings } from '@/actions/pageActions';
import { generateSeoSectionAction } from '@/actions/pageActions';
import type { SeoGenerationContext } from '@/actions/pageActions';
import { getEntitySeoAction, saveEntitySeoAction, normalizePackageSchemaAction } from '@/actions/seoActions';
import type { SeoEntityType } from '@/lib/seoMetadata';
import { SEO_TITLE_LIMIT, SEO_DESCRIPTION_LIMIT, seoTextIndicator, validateSeoText } from '@/lib/seoLimits';
import ModalPortal from '@/components/ui/ModalPortal';

interface SeoCenterModalProps {
  isOpen: boolean;
  onClose: () => void;
  pageData: {
    id: number | string;
    entityType?: SeoEntityType;
    title: string;
    slug: string;
    metaTitle?: string;
    metaDescription?: string;
    bannerBgImage?: string;
    sections?: any;
    seoData?: any;
  } | null;
  onSaveSuccess?: () => void;
}

export default function SeoCenterModal({
  isOpen,
  onClose,
  pageData,
  onSaveSuccess,
}: SeoCenterModalProps) {
  const [activeTab, setActiveTab] = useState<
    'traditional' | 'alt' | 'geo' | 'aeo' | 'schema' | 'technical' | 'score'
  >('traditional');

  const mainRef = useRef<HTMLDivElement>(null);
  const isPageEntity = !pageData?.entityType || pageData.entityType === 'page';

  // Form State
  const [metaTitle, setMetaTitle] = useState('');
  const [metaDescription, setMetaDescription] = useState('');
  const [metaKeywords, setMetaKeywords] = useState('');
  const [heroAlt, setHeroAlt] = useState('');
  const [ogCardAlt, setOgCardAlt] = useState('');
  const [geoSummary, setGeoSummary] = useState('');
  const [geoClusters, setGeoClusters] = useState('');
  const [aeoFaqs, setAeoFaqs] = useState('');
  const [schemaType, setSchemaType] = useState('WebPage');
  const [jsonLdPayload, setJsonLdPayload] = useState('');
  const [canonicalUrl, setCanonicalUrl] = useState('');
  const [seoOrigin, setSeoOrigin] = useState('https://new.britishhajtravel.com');
  const [noIndex, setNoIndex] = useState(false);
  const [noFollow, setNoFollow] = useState(false);
  const [ogImageUrl, setOgImageUrl] = useState('');

  // Preview Mode
  const [previewDevice, setPreviewDevice] = useState<'desktop' | 'mobile'>('desktop');

  // Generation & Save state (All hooks called unconditionally at top)
  const [generatingSection, setGeneratingSection] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [saveToast, setSaveToast] = useState('');

  // Smooth scroll handler for tabs
  const scrollToSection = (
    tabKey: 'traditional' | 'alt' | 'geo' | 'aeo' | 'schema' | 'technical' | 'score',
    sectionId: string
  ) => {
    setActiveTab(tabKey);
    const targetEl = document.getElementById(sectionId);
    if (targetEl) {
      targetEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  // Helper to cleanly truncate/fit text within character limits at word boundaries
  const fitText = (text: string, maxLen: number): string => {
    const cleaned = text.replace(/\s+/g, ' ').trim();
    if (cleaned.length <= maxLen) return cleaned;
    const truncated = cleaned.slice(0, maxLen - 3);
    const lastSpace = truncated.lastIndexOf(' ');
    if (lastSpace > 20) {
      return `${truncated.slice(0, lastSpace)}...`;
    }
    return `${truncated}...`;
  };

  const generateOptimalTitle = (rawTitle: string): string => {
    const title = (rawTitle || 'British Hajj Travel UK').trim();
    const brandSuffix = ' | British Hajj Travel';
    const fullBrandSuffix = ' | British Hajj Travel UK';

    // If title alone + brand fits in 60
    if (`${title}${fullBrandSuffix}`.length <= 60) {
      return `${title}${fullBrandSuffix}`;
    }
    if (`${title}${brandSuffix}`.length <= 60) {
      return `${title}${brandSuffix}`;
    }
    if (title.length <= 60) {
      return title;
    }
    return fitText(title, 60);
  };

  const generateOptimalDescription = (rawTitle: string): string => {
    const title = (rawTitle || 'British Hajj Travel UK').trim();
    const candidate = `Book certified ${title} with British Hajj Travel UK. Official visa processing, flights, luxury hotels & 24/7 dedicated support.`;
    if (candidate.length <= 160) {
      return candidate;
    }
    const shorter = `Explore official ${title} packages by British Hajj Travel UK. Verified visa support, top hotel bookings & flights.`;
    if (shorter.length <= 160) {
      return shorter;
    }
    return fitText(`Explore official ${title} packages by British Hajj Travel UK. Verified visas, luxury hotel bookings & 24/7 support.`, 160);
  };

  // Populate data from the entity-specific SEO record. This prevents package/blog IDs
  // from colliding with site page IDs in the legacy page_seo_* settings keys.
  useEffect(() => {
    let cancelled = false;

    const populate = async () => {
      if (!pageData) return;

      const pageTitle = pageData.title || 'British Hajj Travel UK';
      const pageSlug = pageData.slug || '/';
      const cleanSlug = pageSlug === '/' ? '' : pageSlug.startsWith('/') ? pageSlug : `/${pageSlug}`;
      let existingSeo = pageData.seoData || {};
      let configuredOrigin = 'https://new.britishhajtravel.com';
      try {
        const siteSettings = await getSeoIntelligenceSettings();
        configuredOrigin = siteSettings?.siteEnvironment === 'production'
          ? 'https://www.britishhajtravel.com'
          : 'https://new.britishhajtravel.com';
      } catch (error) {
        console.warn('Could not load SEO environment; defaulting preview to staging.', error);
      }

      try {
        const storedSeo = await getEntitySeoAction(pageData.entityType || 'page', pageData.id);
        if (storedSeo && typeof storedSeo === 'object') {
          existingSeo = { ...existingSeo, ...storedSeo };
        }
      } catch (err) {
        console.warn('SEO entity lookup failed; using data supplied by the admin screen.', err);
      }

      if (cancelled) return;
      setSeoOrigin(configuredOrigin);

      setMetaTitle(existingSeo.metaTitle || pageData.metaTitle || generateOptimalTitle(pageTitle));
      setMetaDescription(existingSeo.metaDescription || pageData.metaDescription || generateOptimalDescription(pageTitle));
      setMetaKeywords(Array.isArray(existingSeo.metaKeywords) ? existingSeo.metaKeywords.join(', ') : (existingSeo.metaKeywords || existingSeo.keywords || ''));
      setHeroAlt(existingSeo.heroAlt || `Official visual illustration and hero presentation for ${pageTitle} at British Hajj Travel UK`);
      setOgCardAlt(existingSeo.ogCardAlt || `Official social share card banner for ${pageTitle} at British Hajj Travel UK`);
      setGeoSummary(existingSeo.geoSummary || `Comprehensive official overview of ${pageTitle} services, Umrah packages, hotel reservations, and visa processing presented by British Hajj Travel UK.`);
      setGeoClusters(existingSeo.geoClusters || `British Hajj Travel UK, Umrah Packages, Hajj Packages, Saudi Visa, Flights, Luxury Hotels, UK Travel Agency`);
      setAeoFaqs(existingSeo.aeoFaqs || `Q: What is the main focus of ${pageTitle} at British Hajj Travel UK?\nA: This page provides official guidance, pricing, and booking details regarding ${pageTitle}.\n\nQ: How can I book packages for ${pageTitle}?\nA: Visit our official website contact section or request a free quote online.`);
      setSchemaType(existingSeo.schemaType || (pageData.entityType === 'package' ? 'Trip' : 'TravelAgency'));

      const initialSchema = {
        '@context': 'https://schema.org',
        '@type': existingSeo.schemaType || (pageData.entityType === 'package' ? 'Trip' : 'TravelAgency'),
        name: `${pageTitle} | British Haj Travel UK`,
        description: pageData.metaDescription || existingSeo.metaDescription || `Official ${pageTitle} packages and travel services provided by British Haj Travel UK.`,
        url: `${configuredOrigin}${cleanSlug}`,
        publisher: {
          '@type': 'Organization',
          name: 'British Haj Travel UK',
        },
      };

      setJsonLdPayload(
        typeof existingSeo.jsonLdPayload === 'string' && existingSeo.jsonLdPayload.trim()
          ? existingSeo.jsonLdPayload
          : JSON.stringify(initialSchema, null, 2)
      );
      setCanonicalUrl(existingSeo.canonicalUrl || `${configuredOrigin}${cleanSlug}`);
      setNoIndex(Boolean(existingSeo.noIndex));
      setNoFollow(Boolean(existingSeo.noFollow));
      setOgImageUrl(existingSeo.ogImageUrl || pageData.bannerBgImage || '');
    };

    populate();
    return () => {
      cancelled = true;
    };
  }, [pageData, isOpen]);

  const buildGenerationContext = (existingContent: Record<string, string> = {}): SeoGenerationContext => {
    const slug = pageData?.slug || '/';
    const normalizedSlug = slug === '/' ? '/' : slug.startsWith('/') ? slug : `/${slug}`;

    return {
      pageTitle: pageData?.title || 'British Hajj Travel UK',
      pageSlug: normalizedSlug,
      metaDescription: metaDescription || pageData?.metaDescription || undefined,
      heroImageUrl: pageData?.bannerBgImage || undefined,
      ogImageUrl: ogImageUrl || pageData?.bannerBgImage || undefined,
      schemaType: schemaType || 'WebPage',
      canonicalUrl: canonicalUrl || `${seoOrigin}${normalizedSlug === '/' ? '' : normalizedSlug}`,
      existingContent,
      siteContext: {
        brandName: 'British Hajj Travel UK',
        domain: seoOrigin,
        industry: 'Hajj, Umrah and Saudi travel',
        logoUrl: `${seoOrigin}/img/logo.png`,
      },
    };
  };

  // Individual section generation handlers with real AI pipeline & safety fallbacks
  const handleGenerateTraditional = async () => {
    if (!pageData) return;
    setGeneratingSection('traditional');
    try {
      const ctx = buildGenerationContext({ metaTitle, metaDescription });
      const res = await generateSeoSectionAction('traditional', ctx);
      if (res.success && res.data) {
        if (res.data.metaTitle) setMetaTitle(fitText(res.data.metaTitle, 60));
        if (res.data.metaDescription) setMetaDescription(fitText(res.data.metaDescription, 160));
        if (res.usedFallback) {
          setSaveToast('Used quick defaults — AI generation is temporarily unavailable.');
          setTimeout(() => setSaveToast(''), 3500);
        }
      }
    } catch (err) {
      console.warn('Traditional SEO generation error:', err);
      const title = pageData.title || 'British Hajj Travel UK';
      setMetaTitle(generateOptimalTitle(title));
      setMetaDescription(generateOptimalDescription(title));
      setSaveToast('Used quick defaults — AI generation is temporarily unavailable.');
      setTimeout(() => setSaveToast(''), 3500);
    } finally {
      setGeneratingSection(null);
    }
  };

  const handleGenerateAltTexts = async () => {
    if (!pageData) return;
    setGeneratingSection('alt');
    try {
      const ctx = buildGenerationContext({ heroAlt, ogCardAlt });
      const res = await generateSeoSectionAction('alt', ctx);
      if (res.success && res.data) {
        if (res.data.heroAlt) setHeroAlt(res.data.heroAlt);
        if (res.data.ogCardAlt) setOgCardAlt(res.data.ogCardAlt);
        if (res.usedFallback) {
          setSaveToast('Used quick defaults — AI generation is temporarily unavailable.');
          setTimeout(() => setSaveToast(''), 3500);
        }
      }
    } catch (err) {
      console.warn('Alt Texts generation error:', err);
      const title = pageData.title || 'British Hajj Travel UK';
      setHeroAlt(`High resolution hero image illustrating ${title} for British Hajj Travel UK`);
      setOgCardAlt(`Official social card image for ${title} package offerings`);
      setSaveToast('Used quick defaults — AI generation is temporarily unavailable.');
      setTimeout(() => setSaveToast(''), 3500);
    } finally {
      setGeneratingSection(null);
    }
  };

  const handleGenerateGeo = async () => {
    if (!pageData) return;
    setGeneratingSection('geo');
    try {
      const ctx = buildGenerationContext({ geoSummary, geoClusters });
      const res = await generateSeoSectionAction('geo', ctx);
      if (res.success && res.data) {
        if (res.data.geoSummary) setGeoSummary(res.data.geoSummary);
        if (res.data.geoClusters) setGeoClusters(res.data.geoClusters);
        if (res.usedFallback) {
          setSaveToast('Used quick defaults — AI generation is temporarily unavailable.');
          setTimeout(() => setSaveToast(''), 3500);
        }
      }
    } catch (err) {
      console.warn('GEO generation error:', err);
      const title = pageData.title || 'British Hajj Travel UK';
      setGeoSummary(`British Hajj Travel UK offers full-service ${title} solutions, including verified visa processing, group packages, custom itineraries, and luxury accommodations.`);
      setGeoClusters(`${title}, Umrah Packages 2026, Hajj Travel, UK Saudi Visas, UK Umrah Travel Agency`);
      setSaveToast('Used quick defaults — AI generation is temporarily unavailable.');
      setTimeout(() => setSaveToast(''), 3500);
    } finally {
      setGeneratingSection(null);
    }
  };

  const handleGenerateAeo = async () => {
    if (!pageData) return;
    setGeneratingSection('aeo');
    try {
      const ctx = buildGenerationContext({ aeoFaqs });
      const res = await generateSeoSectionAction('aeo', ctx);
      if (res.success && res.data) {
        if (res.data.formattedFaqs) {
          setAeoFaqs(res.data.formattedFaqs);
        }
        if (res.usedFallback) {
          setSaveToast('Used quick defaults — AI generation is temporarily unavailable.');
          setTimeout(() => setSaveToast(''), 3500);
        }
      }
    } catch (err) {
      console.warn('AEO generation error:', err);
      const title = pageData.title || 'British Hajj Travel UK';
      setAeoFaqs(`Q: What is included in ${title} at British Hajj Travel UK?\nA: This package includes verified visa assistance, round-trip flight bookings, 5-star hotel accommodations in Makkah and Madinah, and reliable ground transfers with guided support throughout your journey.\n\nQ: What is the cost of ${title} packages?\nA: Package pricing varies depending on travel dates, airline choice, and room occupancy. Contact our UK travel team for an itemized and transparent quotation with zero hidden fees.\n\nQ: How can I book or apply for ${title}?\nA: You can easily reserve your spot by submitting an online inquiry on our official website, calling our customer care desk, or visiting our UK travel team.\n\nQ: What are the eligibility and document requirements for ${title}?\nA: British travelers require a valid passport with at least six months validity, passport-sized photographs, and required immunization records as mandated by Saudi authorities.\n\nQ: Why choose British Hajj Travel UK for ${title}?\nA: We are an authorized and licensed pilgrimage provider offering decade-long experience, dedicated 24/7 on-ground assistance, and curated five-star hospitality for British pilgrims.`);
      setSaveToast('Used quick defaults — AI generation is temporarily unavailable.');
      setTimeout(() => setSaveToast(''), 3500);
    } finally {
      setGeneratingSection(null);
    }
  };

  const handleGenerateSchema = async () => {
    if (!pageData) return;
    setGeneratingSection('schema');
    try {
      const ctx = buildGenerationContext({ jsonLdPayload });
      const res = await generateSeoSectionAction('schema', ctx);
      if (res.success && res.data) {
        try {
          const rawObj = typeof res.data === 'string' ? JSON.parse(res.data) : res.data;
          const sanitizedObj = pageData.entityType === 'package' ? await normalizePackageSchemaAction(pageData.id, rawObj) : rawObj;
          const payloadStr = JSON.stringify(sanitizedObj, null, 2);
          setJsonLdPayload(payloadStr);
        } catch (jsonErr) {
          console.warn('Schema JSON parse validation failed, using fallback:', jsonErr);
          setSaveToast('Schema generation failed validation, using default template.');
          setTimeout(() => setSaveToast(''), 3500);
        }
        if (res.usedFallback) {
          setSaveToast('Used quick defaults — AI generation is temporarily unavailable.');
          setTimeout(() => setSaveToast(''), 3500);
        }
      }
    } catch (err) {
      console.warn('Schema generation error:', err);
      setSaveToast('Used quick defaults — AI generation is temporarily unavailable.');
      setTimeout(() => setSaveToast(''), 3500);
    } finally {
      setGeneratingSection(null);
    }
  };

  const handleGenerateTechnical = async () => {
    if (!pageData) return;
    setGeneratingSection('technical');
    try {
      const ctx = buildGenerationContext();
      const res = await generateSeoSectionAction('technical', ctx);
      if (res.success && res.data) {
        if (res.data.canonicalUrl) {
          const normalized = pageData.slug === '/' ? '' : pageData.slug.startsWith('/') ? pageData.slug : `/${pageData.slug}`;
          setCanonicalUrl(`${seoOrigin}${normalized}`);
        }
        if (typeof res.data.noIndex === 'boolean') setNoIndex(res.data.noIndex);
      }
    } catch (err) {
      const cleanSlug = pageData.slug === '/' ? '' : pageData.slug.startsWith('/') ? pageData.slug : `/${pageData.slug}`;
      setCanonicalUrl(`${seoOrigin}${cleanSlug}`);
      setNoIndex(false);
    } finally {
      setGeneratingSection(null);
    }
  };

  // Calculate live readiness score & validate schema type properties
  const isTitleOk = metaTitle.length >= 30 && metaTitle.length <= 60;
  const isDescOk = metaDescription.length >= 70 && metaDescription.length <= 160;
  const isHeroAltOk = heroAlt.trim().length > 10;
  const isOgAltOk = ogCardAlt.trim().length > 10;

  let isSchemaOk = false;
  try {
    const cleanJsonLd = jsonLdPayload.trim().replace(/^<script\b[^>]*>/i, '').replace(/<\/script>\s*$/i, '').trim();
    const parsedSchema = JSON.parse(cleanJsonLd);
    if (Array.isArray(parsedSchema)) {
      isSchemaOk = parsedSchema.length > 0 && parsedSchema.every(node => node && typeof node === 'object' && (node['@type'] || node['@graph']));
    } else if (parsedSchema && (parsedSchema['@graph'] || parsedSchema['@context']) && (parsedSchema['@type'] || parsedSchema['@graph'])) {
      const type = parsedSchema['@type'];
      if (Array.isArray(parsedSchema['@graph']) && parsedSchema['@graph'].length > 0) {
        isSchemaOk = true;
      } else if (type === 'TravelAgency') {
        isSchemaOk = Boolean(parsedSchema.name && parsedSchema.url);
      } else if (type === 'Product') {
        isSchemaOk = Boolean(parsedSchema.name && parsedSchema.url);
      } else if (type === 'Article') {
        isSchemaOk = Boolean(parsedSchema.headline || parsedSchema.name);
      } else if (type === 'Organization' || type === 'WebPage') {
        isSchemaOk = Boolean(parsedSchema.name && parsedSchema.url);
      } else {
        isSchemaOk = true;
      }
    }
  } catch {
    isSchemaOk = false;
  }

  let overallScore = 30;
  if (isTitleOk) overallScore += 20;
  if (isDescOk) overallScore += 20;
  if (isHeroAltOk) overallScore += 10;
  if (isOgAltOk) overallScore += 10;
  if (isSchemaOk) overallScore += 10;

  const traditionalPct = Math.round(((isTitleOk ? 50 : metaTitle.trim() ? 25 : 0) + (isDescOk ? 50 : metaDescription.trim() ? 25 : 0)));
  const hasGeoSummary = geoSummary.trim().length >= 30;
  const hasGeoClusters = geoClusters.length > 0;
  const hasAeoFaqs = aeoFaqs.length > 0;
  const aeoGeoPct = Math.round((hasGeoSummary ? 40 : geoSummary.trim() ? 20 : 0) + (hasGeoClusters ? 30 : 0) + (hasAeoFaqs ? 30 : 0));
  const schemaPct = isSchemaOk ? 100 : (jsonLdPayload.trim() ? 40 : 0);

  const seoChecklistChecks: Array<{ ok: boolean; warn?: boolean; label: string; badge: string }> = [
    {
      ok: isTitleOk,
      warn: Boolean(metaTitle.trim()) && !isTitleOk,
      label: isTitleOk ? 'Meta Title is optimally formatted' : metaTitle.trim() ? `Meta Title length (${metaTitle.length}/60) needs tuning` : 'Meta Title is missing',
      badge: 'Traditional SEO',
    },
    {
      ok: isDescOk,
      warn: Boolean(metaDescription.trim()) && !isDescOk,
      label: isDescOk ? 'Meta Description is optimally formatted' : metaDescription.trim() ? `Meta Description length (${metaDescription.length}/160) needs tuning` : 'Meta Description is missing',
      badge: 'Traditional SEO',
    },
    {
      ok: isSchemaOk,
      label: isSchemaOk ? 'JSON-LD Schema is valid JSON' : 'JSON-LD Schema is missing or invalid',
      badge: 'Schema Valid',
    },
    {
      ok: isHeroAltOk,
      warn: true,
      label: isHeroAltOk ? 'Featured Hero Image Alt Text configured' : 'Featured Hero Image Alt Text is recommended',
      badge: 'Media / A11y',
    },
    {
      ok: hasGeoSummary && hasAeoFaqs,
      warn: !hasGeoSummary || !hasAeoFaqs,
      label: hasGeoSummary && hasAeoFaqs ? 'GEO Summary & AEO FAQs configured' : 'Add GEO Summary & AEO FAQs for AI search visibility',
      badge: 'AEO / GEO',
    },
  ];
  const criticalFixesCount = seoChecklistChecks.filter((c) => !c.ok && !c.warn).length;
  const warningsCount = seoChecklistChecks.filter((c) => !c.ok && Boolean(c.warn)).length;
  const passedChecksCount = seoChecklistChecks.filter((c) => c.ok).length;

  if (!isOpen || !pageData) return null;

  const handleSaveSeo = async () => {
    const invalid = isPageEntity ? null : validateSeoText({ metaTitle, metaDescription });
    if (invalid) { setSaveToast(invalid); setActiveTab('traditional'); return; }
    setIsSaving(true);
    setSaveToast('');

    const seoPayload = {
      metaTitle,
      metaDescription,
      metaKeywords,
      heroAlt,
      ogCardAlt,
      geoSummary,
      geoClusters,
      aeoFaqs,
      schemaType,
      jsonLdPayload,
      canonicalUrl,
      noIndex,
      noFollow,
      ogImageUrl,
      updatedAt: new Date().toISOString(),
    };

    try {
      const result = await saveEntitySeoAction(pageData.entityType || 'page', pageData.id, seoPayload);
      if (!result.success) {
        throw new Error(result.error || 'Failed to save SEO configuration.');
      }

      if (pageData.entityType === 'package') {
        const saved = await getEntitySeoAction('package', pageData.id).catch(() => null);
        const savedJsonLd = saved && 'jsonLdPayload' in saved ? saved.jsonLdPayload : null;
        if (typeof savedJsonLd === 'string' && savedJsonLd) setJsonLdPayload(savedJsonLd);
      }
      setSaveToast('SEO configuration saved successfully!');
      if (onSaveSuccess) onSaveSuccess();
      setTimeout(() => setSaveToast(''), 3000);
    } catch (err) {
      setSaveToast(err instanceof Error ? err.message : 'Failed to save SEO configuration. Please try again.');
      setTimeout(() => setSaveToast(''), 3000);
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <ModalPortal>
      <div className="fixed inset-0 z-[99999] flex items-center justify-center p-4 sm:p-6 bg-slate-950/80 backdrop-blur-md animate-in fade-in duration-200 overflow-hidden">
      <div className="bg-[#F8FAFC] w-full max-w-6xl h-[86vh] max-h-[820px] rounded-3xl shadow-2xl border border-slate-800 flex flex-col overflow-hidden text-slate-800 animate-in zoom-in-95 duration-200 my-auto">

        {/* ── Sleek Dark Top Header Bar ── */}
        <header className="bg-[#0F172A] text-white border-b border-slate-800 px-6 py-3.5 flex items-center justify-between gap-4 shrink-0 shadow-md">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-primary flex items-center justify-center text-white shadow-md shadow-primary/30 shrink-0">
              <Sliders className="w-4 h-4" />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-sm font-black text-white m-0 tracking-tight">SEO Center</h2>
                <span className="text-gray-500 text-xs font-medium">— Editing:</span>
                <span className="text-xs font-bold text-amber-300 bg-amber-950/80 border border-emerald-700/60 px-2.5 py-0.5 rounded-full">
                  {pageData.title}
                </span>
                <span className="text-[9px] font-black uppercase tracking-wider text-red bg-red/20 border border-[#DB9E30]/40 px-2 py-0.5 rounded-md">
                  Next-Gen Intelligence
                </span>
              </div>
              <p className="text-[10px] text-soft-ink m-0 mt-0.5">
                Real-time automated diagnostic health &amp; AI search engine indexability suite
              </p>
            </div>
          </div>

          {/* Top Actions */}
          <div className="flex items-center gap-2 shrink-0">
            {/* Live Preview Button */}
            <button
              type="button"
              onClick={() => scrollToSection('score', 'seo-sec-score')}
              className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 text-xs font-bold transition-colors cursor-pointer"
            >
              <Eye className="w-3.5 h-3.5 text-gray-500" />
              <span>Live Preview</span>
            </button>

            {/* Save Button */}
            <button
              type="button"
              onClick={handleSaveSeo}
              disabled={isSaving}
              className="flex items-center gap-1.5 px-4 py-1.5 rounded-full bg-primary hover:bg-white hover:text-primary text-white text-xs font-extrabold transition-colors cursor-pointer shadow-xs border border-primary/40"
            >
              {isSaving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
              <span>Save All SEO</span>
            </button>

            {/* Close Modal Button */}
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-full text-white bg-red hover:bg-red-700 transition-colors cursor-pointer border-none ml-1"
              title="Close SEO Center"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </header>

        {/* Save Toast */}
        {saveToast && (
          <div className="bg-primary text-white text-xs font-bold px-6 py-2 flex items-center justify-between shrink-0">
            <span className="flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4" /> {saveToast}
            </span>
            <button type="button" onClick={() => setSaveToast('')} className="text-white hover:opacity-80">
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* ── Main Body Split: Left Sidebar Nav + Right Panel Content ── */}
        <div className="flex-1 flex overflow-hidden">
          {/* Left Navigation Sidebar Tabs */}
          <aside className="w-60 min-w-[240px] bg-white border-r border-slate-200 p-4 space-y-1.5 overflow-y-auto shrink-0">
            <div className="text-[10px] font-extrabold uppercase tracking-wider text-gray-500 px-3 pb-2">
              SEO Categories
            </div>

            <button
              type="button"
              onClick={() => scrollToSection('traditional', 'seo-sec-traditional')}
              className={`w-full flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl text-xs font-bold transition-all text-left border cursor-pointer ${activeTab === 'traditional'
                ? 'bg-primary text-white border-primary shadow-md'
                : 'text-slate-700 hover:bg-slate-100'
                }`}
            >
              <Search className={`w-4 h-4 shrink-0 ${activeTab === 'traditional' ? 'text-white' : 'text-primary'}`} />
              <span>Traditional SEO</span>
            </button>

            <button
              type="button"
              onClick={() => scrollToSection('alt', 'seo-sec-alt')}
              className={`w-full flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl text-xs font-bold transition-all text-left border cursor-pointer ${activeTab === 'alt'
                ? 'bg-primary text-white border-primary shadow-md'
                : 'text-slate-700 hover:bg-slate-100'
                }`}
            >
              <ImageIcon className={`w-4 h-4 shrink-0 ${activeTab === 'alt' ? 'text-white' : 'text-sky-600'}`} />
              <span>Alt Texts</span>
            </button>

            <button
              type="button"
              onClick={() => scrollToSection('geo', 'seo-sec-geo')}
              className={`w-full flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl text-xs font-bold transition-all text-left border cursor-pointer ${activeTab === 'geo'
                ? 'bg-primary text-white border-primary shadow-md'
                : 'text-slate-700 hover:bg-slate-100'
                }`}
            >
              <Zap className={`w-4 h-4 shrink-0 ${activeTab === 'geo' ? 'text-red' : 'text-amber-500'}`} />
              <span>GEO (Generative AI)</span>
            </button>

            <button
              type="button"
              onClick={() => scrollToSection('aeo', 'seo-sec-aeo')}
              className={`w-full flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl text-xs font-bold transition-all text-left border cursor-pointer ${activeTab === 'aeo'
                ? 'bg-primary text-white border-primary shadow-md'
                : 'text-slate-700 hover:bg-slate-100'
                }`}
            >
              <MessageSquare className={`w-4 h-4 shrink-0 ${activeTab === 'aeo' ? 'text-white' : 'text-indigo-600'}`} />
              <span>AEO (Voice &amp; Answer)</span>
            </button>

            <button
              type="button"
              onClick={() => scrollToSection('schema', 'seo-sec-schema')}
              className={`w-full flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl text-xs font-bold transition-all text-left border cursor-pointer ${activeTab === 'schema'
                ? 'bg-primary text-white border-primary shadow-md'
                : 'text-slate-700 hover:bg-slate-100'
                }`}
            >
              <FileCode className={`w-4 h-4 shrink-0 ${activeTab === 'schema' ? 'text-white' : 'text-primary'}`} />
              <span>JSON-LD Schema</span>
            </button>

            <button
              type="button"
              onClick={() => scrollToSection('technical', 'seo-sec-technical')}
              className={`w-full flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl text-xs font-bold transition-all text-left border cursor-pointer ${activeTab === 'technical'
                ? 'bg-primary text-white border-primary shadow-md'
                : 'text-slate-700 hover:bg-slate-100'
                }`}
            >
              <Sliders className={`w-4 h-4 shrink-0 ${activeTab === 'technical' ? 'text-white' : 'text-purple-600'}`} />
              <span>Technical SEO</span>
            </button>

            <button
              type="button"
              onClick={() => scrollToSection('score', 'seo-sec-score')}
              className={`w-full flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl text-xs font-bold transition-all text-left border cursor-pointer ${activeTab === 'score'
                ? 'bg-primary text-white border-primary shadow-md'
                : 'text-slate-700 hover:bg-slate-100'
                }`}
            >
              <BarChart3 className={`w-4 h-4 shrink-0 ${activeTab === 'score' ? 'text-white' : 'text-rose-500'}`} />
              <span>Validation &amp; Score</span>
            </button>
          </aside>

          {/* Right Scrollable Content Panel */}
          <main ref={mainRef} className="flex-1 p-6 space-y-6 overflow-y-auto bg-[#F8FAFC] scroll-smooth">
            {/* ── 1. Meta Data Management ── */}
            <section id="seo-sec-traditional" className="bg-white rounded-2xl p-4 border border-slate-200 shadow-xs space-y-4 scroll-mt-6">
              <div className="flex items-center justify-between gap-4 flex-wrap">
                <div>
                  <h3 className="text-sm font-extrabold text-slate-900 m-0">Meta Data Management</h3>
                  <p className="text-xs text-gray-500 m-0 mt-0.5">
                    Optimize title, description, and target keywords for standard search engines (strictly within 60 &amp; 160 characters).
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleGenerateTraditional}
                  disabled={generatingSection === 'traditional'}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-gradient-to-r from-primary to-primary text-white text-xs font-extrabold shadow-sm hover:shadow-md hover:brightness-110 transition-all cursor-pointer disabled:opacity-75 border border-emerald-500/30 shrink-0"
                >
                  {generatingSection === 'traditional' ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span>Optimizing...</span>
                    </>
                  ) : (
                    <>
                      <Sparkles className="w-3.5 h-3.5 text-white" />
                      <span>Generate Traditional SEO</span>
                    </>
                  )}
                </button>
              </div>

              <div className="space-y-4">
                {/* Meta Title */}
                <div>
                  <div className="flex justify-between text-xs mb-1">
                    <label className="font-extrabold text-slate-700">Meta Title</label>
                    <span
                      className={`font-mono text-[11px] font-bold ${!isPageEntity && seoTextIndicator(metaTitle, SEO_TITLE_LIMIT, 30) === 'green' ? 'text-emerald-700' : !isPageEntity && seoTextIndicator(metaTitle, SEO_TITLE_LIMIT, 30) === 'red' ? 'text-red-700' : 'text-amber-600'}` }
                    >
                      {isPageEntity ? `${metaTitle.length} characters` : `${metaTitle.length}/${SEO_TITLE_LIMIT} characters ${isTitleOk ? '· Good' : metaTitle.length > SEO_TITLE_LIMIT ? '· Too long' : '· Improve'}`}
                    </span>
                  </div>
                  <input
                    type="text"
                    value={metaTitle}
                    maxLength={isPageEntity ? undefined : SEO_TITLE_LIMIT}
                    onChange={(e) => setMetaTitle(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-xs text-slate-800 font-semibold focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary"
                    placeholder="Enter meta title..."
                  />
                </div>

                {/* Meta Description */}
                <div>
                  <div className="flex justify-between text-xs mb-1">
                    <label className="font-extrabold text-slate-700">Meta Description</label>
                    <span
                      className={`font-mono text-[11px] font-bold ${!isPageEntity && seoTextIndicator(metaDescription, SEO_DESCRIPTION_LIMIT, 70) === 'green' ? 'text-emerald-700' : !isPageEntity && seoTextIndicator(metaDescription, SEO_DESCRIPTION_LIMIT, 70) === 'red' ? 'text-red-700' : 'text-amber-600'}` }
                    >
                      {isPageEntity ? `${metaDescription.length} characters` : `${metaDescription.length}/${SEO_DESCRIPTION_LIMIT} characters ${isDescOk ? '· Good' : metaDescription.length > SEO_DESCRIPTION_LIMIT ? '· Too long' : '· Improve'}`}
                    </span>
                  </div>
                  <textarea
                    rows={3}
                    value={metaDescription}
                    maxLength={isPageEntity ? undefined : SEO_DESCRIPTION_LIMIT}
                    onChange={(e) => setMetaDescription(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-xs text-slate-800 font-medium focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary"
                    placeholder="Enter meta description..."
                  />
                </div>

                {/* Meta Keywords (optional, retained for engines/tools that still consume them) */}
                <div>
                  <label className="block text-xs font-extrabold text-slate-700 mb-1">Meta Keywords <span className="font-medium text-gray-500">(optional)</span></label>
                  <textarea
                    rows={2}
                    value={metaKeywords}
                    onChange={(e) => setMetaKeywords(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-xs text-slate-800 font-medium focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary"
                    placeholder="hajj packages, umrah packages, saudi visa"
                  />
                  <p className="mt-1 mb-0 text-[10px] text-gray-500">Comma-separated. This does not replace the title or description and is not required for Google ranking.</p>
                </div>
              </div>
            </section>

            {/* ── 2. Smart Accessibility Engine (Alt Texts) ── */}
            <section id="seo-sec-alt" className="bg-white rounded-2xl p-4 border border-slate-200 shadow-xs space-y-4 scroll-mt-6">
              <div className="flex items-center justify-between gap-4 flex-wrap">
                <div>
                  <h3 className="text-sm font-extrabold text-slate-900 m-0 flex items-center gap-1.5">
                    <Sparkles className="w-4 h-4 text-primary" /> Smart Accessibility Engine
                  </h3>
                  <p className="text-xs text-gray-500 m-0 mt-0.5">
                    Automatically analyze page images, OpenGraph social cards, and generate descriptive, SEO-friendly alt text.
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleGenerateAltTexts}
                    disabled={generatingSection === 'alt'}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-gradient-to-r from-primary to-primary text-white text-xs font-extrabold shadow-sm hover:shadow-md hover:brightness-110 transition-all cursor-pointer disabled:opacity-75 border border-emerald-500/30 shrink-0"
                  >
                    {generatingSection === 'alt' ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        <span>Optimizing...</span>
                      </>
                    ) : (
                      <>
                        <Sparkles className="w-3.5 h-3.5 text-white" />
                        <span>Generate Alt Texts</span>
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => scrollToSection('technical', 'seo-sec-technical')}
                    className="inline-flex items-center gap-1 text-[11px] font-bold text-primary bg-emerald-50 border border-emerald-200 px-3 py-1.5 rounded-full hover:bg-emerald-100 transition-colors cursor-pointer"
                  >
                    <Plus className="w-3 h-3" /> Social Card Image
                  </button>
                </div>
              </div>

              <div className="space-y-3">
                {/* Hero Image Alt */}
                <div className="flex items-center gap-4 p-3 rounded-2xl border border-slate-200 bg-slate-50/50">
                  <div className="w-16 h-12 rounded-xl bg-slate-200 overflow-hidden shrink-0 flex items-center justify-center text-gray-500">
                    <ImageIcon className="w-6 h-6" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between mb-1">
                      <span className="text-xs font-bold text-slate-800">Featured Hero Image</span>
                      <span className="text-[10px] font-bold text-emerald-700 bg-emerald-100 border border-emerald-300 px-2 py-0.5 rounded-full">
                        Optimized
                      </span>
                    </div>
                    <input
                      type="text"
                      value={heroAlt}
                      onChange={(e) => setHeroAlt(e.target.value)}
                      className="w-full px-3 py-1.5 rounded-lg border border-slate-300 text-xs text-slate-700 bg-white"
                      placeholder="Descriptive alt text for screen readers & search engines..."
                    />
                  </div>
                </div>

                {/* Open Graph Social Card Alt */}
                <div className="flex items-center gap-4 p-3 rounded-2xl border border-slate-200 bg-slate-50/50">
                  <div className="w-16 h-12 rounded-xl bg-slate-200 overflow-hidden shrink-0 flex items-center justify-center text-gray-500">
                    <Globe className="w-6 h-6 text-primary" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between mb-1">
                      <span className="text-xs font-bold text-slate-800">Open Graph Social Share Card</span>
                      <span className="text-[10px] font-bold text-emerald-700 bg-emerald-100 border border-emerald-300 px-2 py-0.5 rounded-full">
                        Optimized
                      </span>
                    </div>
                    <input
                      type="text"
                      value={ogCardAlt}
                      onChange={(e) => setOgCardAlt(e.target.value)}
                      className="w-full px-3 py-1.5 rounded-lg border border-slate-300 text-xs text-slate-700 bg-white"
                      placeholder="Social card image description..."
                    />
                  </div>
                </div>
              </div>
            </section>

            {/* ── 3. GEO (Generative Engine Optimization) ── */}
            <section id="seo-sec-geo" className="bg-white rounded-2xl p-4 border border-slate-200 shadow-xs space-y-4 scroll-mt-6">
              <div className="flex items-center justify-between gap-4 flex-wrap">
                <div>
                  <h3 className="text-sm font-extrabold text-slate-900 m-0">GEO (Generative Engine Optimization)</h3>
                  <p className="text-xs text-gray-500 m-0 mt-0.5">
                    Optimize content discoverability for LLMs (ChatGPT, Gemini, Claude, Perplexity).
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleGenerateGeo}
                  disabled={generatingSection === 'geo'}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-gradient-to-r from-primary to-primary text-white text-xs font-extrabold shadow-sm hover:shadow-md hover:brightness-110 transition-all cursor-pointer disabled:opacity-75 border border-emerald-500/30 shrink-0"
                >
                  {generatingSection === 'geo' ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span>Optimizing...</span>
                    </>
                  ) : (
                    <>
                      <Sparkles className="w-3.5 h-3.5 text-white" />
                      <span>Generate GEO</span>
                    </>
                  )}
                </button>
              </div>

              <div className="space-y-3">
                <div>
                  <label className="block text-xs font-extrabold text-slate-700 mb-1">AI Page Summary &amp; Facts</label>
                  <textarea
                    rows={3}
                    value={geoSummary}
                    onChange={(e) => setGeoSummary(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-xs text-slate-800 bg-slate-50/50"
                  />
                </div>

                <div>
                  <label className="block text-xs font-extrabold text-slate-700 mb-1">Entity &amp; Topic Clusters</label>
                  <input
                    type="text"
                    value={geoClusters}
                    onChange={(e) => setGeoClusters(e.target.value)}
                    className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-xs text-slate-800 bg-slate-50/50"
                  />
                </div>
              </div>
            </section>

            {/* ── 4. AEO (Answer Engine Optimization) ── */}
            <section id="seo-sec-aeo" className="bg-white rounded-2xl p-4 border border-slate-200 shadow-xs space-y-4 scroll-mt-6">
              <div className="flex items-center justify-between gap-4 flex-wrap">
                <div>
                  <h3 className="text-sm font-extrabold text-slate-900 m-0">AEO (Answer Engine Optimization)</h3>
                  <p className="text-xs text-gray-500 m-0 mt-0.5">
                    Optimize for Featured Snippets, Voice Search, and &quot;People Also Ask&quot; blocks.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleGenerateAeo}
                  disabled={generatingSection === 'aeo'}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-gradient-to-r from-primary to-primary text-white text-xs font-extrabold shadow-sm hover:shadow-md hover:brightness-110 transition-all cursor-pointer disabled:opacity-75 border border-emerald-500/30 shrink-0"
                >
                  {generatingSection === 'aeo' ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span>Optimizing...</span>
                    </>
                  ) : (
                    <>
                      <Sparkles className="w-3.5 h-3.5 text-white" />
                      <span>Generate AEO</span>
                    </>
                  )}
                </button>
              </div>

              <div>
                <label className="block text-xs font-extrabold text-slate-700 mb-1">Auto-Generated FAQ Section</label>
                <textarea
                  rows={4}
                  value={aeoFaqs}
                  onChange={(e) => setAeoFaqs(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-xs text-slate-800 font-mono bg-slate-50/50"
                />
              </div>
            </section>

            {/* ── 5. Dynamic JSON-LD Schema ── */}
            <section id="seo-sec-schema" className="bg-white rounded-2xl p-4 border border-slate-200 shadow-xs space-y-4 scroll-mt-6">
              <div className="flex items-center justify-between gap-4 flex-wrap">
                <div>
                  <h3 className="text-sm font-extrabold text-slate-900 m-0">Dynamic JSON-LD Schema</h3>
                  <p className="text-xs text-gray-500 m-0 mt-0.5">
                    Manage structured data to help search engines understand page context.
                  </p>
                  {pageData?.entityType === 'blog' && (
                    <p className="mt-2 text-xs leading-relaxed text-emerald-800">
                      FAQs from the Blog FAQs editor generate FAQPage JSON-LD automatically.
                      They are merged with this custom schema on the published blog, so do not add a second FAQPage here.
                    </p>
                  )}
                </div>
                <button
                  type="button"
                  onClick={handleGenerateSchema}
                  disabled={generatingSection === 'schema'}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-gradient-to-r from-primary to-primary text-white text-xs font-extrabold shadow-sm hover:shadow-md hover:brightness-110 transition-all cursor-pointer disabled:opacity-75 border border-emerald-500/30 shrink-0"
                >
                  {generatingSection === 'schema' ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span>Optimizing...</span>
                    </>
                  ) : (
                    <>
                      <Sparkles className="w-3.5 h-3.5 text-white" />
                      <span>Generate JSON-LD Schema</span>
                    </>
                  )}
                </button>
              </div>

              <div className="space-y-3">
                <div>
                  <label className="block text-xs font-extrabold text-slate-700 mb-1">Primary Schema Type</label>
                  <select
                    value={schemaType}
                    onChange={(e) => setSchemaType(e.target.value)}
                    className="w-full max-w-xs px-3.5 py-2 rounded-xl border border-slate-300 text-xs text-slate-800 font-bold bg-white"
                  >
                    <option value="WebPage">WebPage</option>
                    <option value="TravelAgency">TravelAgency</option>
                    <option value="Product">Product / Package</option>
                    <option value="Trip">Trip / Travel Package</option>
                    <option value="Article">Article</option>
                    <option value="Organization">Organization</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-extrabold text-slate-700 mb-1">JSON-LD</label>
                  <div className="relative bg-slate-900 rounded-2xl p-4 overflow-hidden border border-slate-700">
                    <textarea
                      rows={8}
                      value={jsonLdPayload}
                      onChange={(e) => setJsonLdPayload(e.target.value)}
                      className="w-full bg-transparent text-emerald-300 font-mono text-xs focus:outline-none resize-y"
                    />
                  </div>
                </div>
              </div>
            </section>

            {/* ── 6. Technical SEO & Social Cards ── */}
            <section id="seo-sec-technical" className="bg-white rounded-2xl p-4 border border-slate-200 shadow-xs space-y-4 scroll-mt-6">
              <div className="flex items-center justify-between gap-4 flex-wrap">
                <div>
                  <h3 className="text-sm font-extrabold text-slate-900 m-0">Technical SEO &amp; Social Cards</h3>
                  <p className="text-xs text-gray-500 m-0 mt-0.5">Canonical URLs, Indexing rules, and Open Graph attributes.</p>
                </div>
                <button
                  type="button"
                  onClick={handleGenerateTechnical}
                  disabled={generatingSection === 'technical'}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-gradient-to-r from-primary to-primary text-white text-xs font-extrabold shadow-sm hover:shadow-md hover:brightness-110 transition-all cursor-pointer disabled:opacity-75 border border-emerald-500/30 shrink-0"
                >
                  {generatingSection === 'technical' ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span>Optimizing...</span>
                    </>
                  ) : (
                    <>
                      <Sparkles className="w-3.5 h-3.5 text-white" />
                      <span>Generate Technical SEO</span>
                    </>
                  )}
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-extrabold text-slate-700 mb-1">Canonical URL</label>
                  <input
                    type="text"
                    value={canonicalUrl}
                    onChange={(e) => setCanonicalUrl(e.target.value)}
                    placeholder={`${seoOrigin}${pageData?.slug === '/' ? '' : pageData?.slug || ''}`}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 bg-white text-xs text-slate-800 focus:ring-2 focus:ring-primary/20 focus:border-primary outline-none"
                  />
                  <p className="text-[11px] text-gray-500 mt-1">Leave auto-filled or enter a custom canonical URL (HTTPS or /path).</p>
                </div>

                <div>
                  <label className="block text-xs font-extrabold text-slate-700 mb-1">Robots Meta</label>
                  <div className="space-y-2 pt-1.5">
                    <div className="flex items-center gap-3">
                      <input
                        type="checkbox"
                        id="noindex-toggle"
                        checked={noIndex}
                        onChange={(e) => setNoIndex(e.target.checked)}
                        className="w-4 h-4 rounded text-primary focus:ring-primary"
                      />
                      <label htmlFor="noindex-toggle" className="text-xs font-semibold text-slate-700 cursor-pointer">
                        Prevent search engines from indexing (noindex)
                      </label>
                    </div>
                    <div className="flex items-center gap-3">
                      <input
                        type="checkbox"
                        id="nofollow-toggle"
                        checked={noFollow}
                        onChange={(e) => setNoFollow(e.target.checked)}
                        className="w-4 h-4 rounded text-primary focus:ring-primary"
                      />
                      <label htmlFor="nofollow-toggle" className="text-xs font-semibold text-slate-700 cursor-pointer">
                        Prevent crawlers from following links (nofollow)
                      </label>
                    </div>
                  </div>
                </div>
              </div>
            </section>

            {/* ── 7. AI Search Readiness Score & Issues Audit ── */}
            <section id="seo-sec-score" className="bg-white rounded-2xl p-6 border border-slate-200 shadow-xs space-y-6 scroll-mt-6">
              <div>
                <h3 className="text-sm font-extrabold text-slate-900 m-0 flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-primary" /> AI Search Readiness Score &amp; Issues Audit
                </h3>
                <p className="text-xs text-gray-500 m-0 mt-0.5">Real-time automated diagnostic audit and issue checklist for this page.</p>
              </div>

              <div className="flex flex-col sm:flex-row items-center gap-6 p-4 rounded-2xl bg-slate-50 border border-slate-200">
                {/* Score Doughnut Gauge */}
                <div className="relative w-28 h-28 shrink-0 flex items-center justify-center">
                  <svg className="w-full h-full transform -rotate-90" viewBox="0 0 36 36">
                    <path
                      className="text-slate-200"
                      strokeWidth="3.5"
                      stroke="currentColor"
                      fill="none"
                      d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831"
                    />
                    <path
                      className="text-emerald-500 transition-all duration-1000 ease-out"
                      strokeDasharray={`${overallScore}, 100`}
                      strokeWidth="3.5"
                      strokeLinecap="round"
                      stroke="currentColor"
                      fill="none"
                      d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831"
                    />
                  </svg>
                  <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
                    <span className="text-2xl font-black text-slate-900">{overallScore}</span>
                    <span className="text-[9px] font-extrabold text-gray-500 uppercase tracking-wider">OVERALL SCORE</span>
                  </div>
                </div>

                {/* Score Breakdown Progress Bars */}
                <div className="flex-1 w-full space-y-3">
                  <div>
                    <div className="flex justify-between text-xs font-bold text-slate-700 mb-1">
                      <span>Traditional SEO</span>
                      <span className={traditionalPct >= 80 ? 'text-primary' : 'text-amber-600'}>{traditionalPct}%</span>
                    </div>
                    <div className="w-full bg-slate-200 rounded-full h-2 overflow-hidden">
                      <div
                        className="bg-amber-500 h-full rounded-full transition-all duration-500"
                        style={{ width: `${traditionalPct}%` }}
                      />
                    </div>
                  </div>

                  <div>
                    <div className="flex justify-between text-xs font-bold text-slate-700 mb-1">
                      <span>Generative &amp; Answer SEO (AEO / GEO)</span>
                      <span className="text-primary">{aeoGeoPct}%</span>
                    </div>
                    <div className="w-full bg-slate-200 rounded-full h-2 overflow-hidden">
                      <div className="bg-emerald-500 h-full rounded-full transition-all duration-500" style={{ width: `${aeoGeoPct}%` }} />
                    </div>
                  </div>

                  <div>
                    <div className="flex justify-between text-xs font-bold text-slate-700 mb-1">
                      <span>Structured JSON-LD Schema</span>
                      <span className="text-primary">{schemaPct}%</span>
                    </div>
                    <div className="w-full bg-slate-200 rounded-full h-2 overflow-hidden">
                      <div
                        className="bg-emerald-500 h-full rounded-full transition-all duration-500"
                        style={{ width: `${schemaPct}%` }}
                      />
                    </div>
                  </div>
                </div>
              </div>

              {/* ── Live Google Search Result Snippet Preview ── */}
              <div className="space-y-3 pt-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-extrabold text-slate-800 flex items-center gap-1.5">
                    <Search className="w-3.5 h-3.5 text-primary" /> LIVE GOOGLE SEARCH RESULT SNIPPET PREVIEW
                  </span>
                  <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-lg border border-slate-200">
                    <button
                      type="button"
                      onClick={() => setPreviewDevice('desktop')}
                      className={`px-2.5 py-1 rounded-md text-[11px] font-bold flex items-center gap-1 transition-all ${previewDevice === 'desktop' ? 'bg-white text-primary shadow-xs' : 'text-gray-500'
                        }`}
                    >
                      <Monitor className="w-3 h-3" /> Desktop
                    </button>
                    <button
                      type="button"
                      onClick={() => setPreviewDevice('mobile')}
                      className={`px-2.5 py-1 rounded-md text-[11px] font-bold flex items-center gap-1 transition-all ${previewDevice === 'mobile' ? 'bg-white text-primary shadow-xs' : 'text-gray-500'
                        }`}
                    >
                      <Smartphone className="w-3 h-3" /> Mobile
                    </button>
                  </div>
                </div>

                {/* Google Search Result Card */}
                <div className={`p-4 rounded-2xl bg-white border border-slate-200 shadow-sm space-y-1 ${previewDevice === 'mobile' ? 'max-w-sm' : ''}`}>
                  <div className="text-[11px] text-emerald-700 truncate font-mono">
                    {canonicalUrl || seoOrigin}
                  </div>
                  <div className="text-base font-bold text-blue-800 hover:underline cursor-pointer truncate">
                    {metaTitle || 'British Haj Travel UK'}
                  </div>
                  <div className="text-xs text-slate-600 line-clamp-2 leading-relaxed">
                    {metaDescription || 'Official travel packages and services.'}
                  </div>
                </div>
              </div>

              {/* ── Audit Checklist & Action Items ── */}
              <div className="space-y-3 pt-2 border-t border-slate-100">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-xs font-extrabold text-red bg-red-50 border border-red-200 px-2.5 py-0.5 rounded-full">
                      {criticalFixesCount} Critical Fixes
                    </span>
                    <span className="text-xs font-extrabold text-amber-600 bg-amber-50 border border-amber-200 px-2.5 py-0.5 rounded-full">
                      {warningsCount} Warnings
                    </span>
                    <span className="text-xs font-extrabold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 rounded-full">
                      {passedChecksCount} Passed
                    </span>
                  </div>
                </div>

                <div className="space-y-2 pt-2">
                  {seoChecklistChecks.map((item, idx) => (
                    <div
                      key={idx}
                      className={`flex items-center justify-between p-2.5 rounded-xl border text-xs ${
                        item.ok
                          ? 'bg-emerald-50/60 border-emerald-100'
                          : item.warn
                            ? 'bg-amber-50/60 border-amber-200'
                            : 'bg-red-50/60 border-red-200'
                      }`}
                    >
                      <span className="flex items-center gap-2 font-bold text-slate-800">
                        <CheckCircle2 className={`w-4 h-4 ${item.ok ? 'text-primary' : item.warn ? 'text-amber-500' : 'text-red-500'}`} />
                        {item.label}
                      </span>
                      <span className="text-[10px] font-bold text-gray-500 bg-white border border-slate-200 px-2 py-0.5 rounded-md">
                        {item.badge}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </section>
          </main>
        </div>
      </div>
    </div>
    </ModalPortal>
  );
}
