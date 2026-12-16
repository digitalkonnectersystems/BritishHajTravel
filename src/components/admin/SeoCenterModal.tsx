'use client';

import { useState, useEffect, useRef } from 'react';
import {
  X,
  Sparkles,
  CheckCircle2,
  AlertTriangle,
  AlertCircle,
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
  Trash2,
  Tag,
} from 'lucide-react';
import { getSeoIntelligenceSettings, generateSeoSectionAction } from '@/actions/pageActions';
import type { SeoGenerationContext } from '@/actions/pageActions';
import {
  getEntitySeoAction,
  saveEntitySeoAction,
  normalizePackageSchemaAction,
  extractEntityKeywordsAction,
  generateOrFetchEntityFaqsAction,
} from '@/actions/seoActions';
import { normalizeCanonicalUrlInput, type SeoEntityType } from '@/lib/seoMetadata';
import { SEO_TITLE_LIMIT, SEO_DESCRIPTION_LIMIT } from '@/lib/seoLimits';
import ModalPortal from '@/components/ui/ModalPortal';

export type SeoTab = 'traditional' | 'alt' | 'geo' | 'aeo' | 'schema' | 'technical' | 'score';

export interface FaqItem {
  question: string;
  answer: string;
}

export interface EntityImageItem {
  url: string;
  label: string;
  alt: string;
  key: string;
}

function buildEntityUrl(entityType: SeoEntityType | undefined, raw: any, origin: string): string {
  const fallbackOrigin = typeof window !== 'undefined' ? window.location.origin : '';
  const baseOrigin = (origin || fallbackOrigin).replace(/\/+$/, '');
  const rawSlug = String(raw?.slug || '').trim();
  const type = (entityType || 'page').toLowerCase();

  if (type === 'package') {
    const clean = rawSlug.replace(/^\/+/, '').replace(/^package\//i, '');
    return clean ? `${baseOrigin}/package/${clean}` : `${baseOrigin}/packages`;
  }
  if (type === 'blog') {
    const clean = rawSlug.replace(/^\/+/, '').replace(/^blogs?\//i, '');
    return clean ? `${baseOrigin}/${clean}` : `${baseOrigin}/blogs`;
  }
  if (type === 'visa') {
    return `${baseOrigin}/saudi-visa`;
  }
  if (type === 'destination') {
    const clean = rawSlug.replace(/^\/+/, '').replace(/^destinations\//i, '');
    return clean ? `${baseOrigin}/destinations/${clean}` : `${baseOrigin}/destinations`;
  }
  if (type === 'visa_processing') {
    const clean = rawSlug.replace(/^\/+/, '').replace(/^visa-processing\//i, '');
    return clean ? `${baseOrigin}/visa-processing/${clean}` : `${baseOrigin}/visa-processing`;
  }

  const cleanPageSlug = rawSlug === '/' ? '' : rawSlug.startsWith('/') ? rawSlug : `/${rawSlug}`;
  return `${baseOrigin}${cleanPageSlug}`;
}

export function extractEntityImages(entityType?: string, pageData?: any): EntityImageItem[] {
  if (!pageData) return [];
  const images: EntityImageItem[] = [];
  const seen = new Set<string>();

  const add = (url?: string | null, label = 'Image', defaultAlt = '', key = '') => {
    if (!url || typeof url !== 'string') return;
    const clean = url.trim();
    if (!clean || clean === '/img/logo.png' || seen.has(clean)) return;
    seen.add(clean);
    images.push({
      url: clean,
      label,
      alt: defaultAlt || `${label} for ${pageData.title || 'British Hajj Travel UK'}`,
      key: key || label.toLowerCase().replace(/[^a-z0-9]+/g, '_'),
    });
  };

  const raw = pageData.raw || pageData;
  const type = (entityType || pageData.entityType || 'page').toLowerCase();

  if (type === 'package') {
    add(raw.featuredImage, 'Package Featured Image', raw.seoSettings?.heroAlt || raw.heroAlt, 'hero');
    add(raw.cardData?.bannerImage, 'Card Banner Image', '', 'banner');
    add(raw.cardData?.makkahHotel?.image, 'Makkah Hotel Image', '5-Star Makkah Hotel Accommodation', 'makkah_hotel');
    add(raw.cardData?.madinahHotel?.image, 'Madinah Hotel Image', '5-Star Madinah Hotel Accommodation', 'madinah_hotel');
    if (Array.isArray(raw.packagesGallery)) {
      raw.packagesGallery.forEach((item: any, idx: number) => {
        const u = typeof item === 'string' ? item : item?.url || item?.image;
        add(u, `Package Gallery Image ${idx + 1}`, '', `gallery_${idx + 1}`);
      });
    }
    if (raw.detailPageData) {
      add(raw.detailPageData.heroBannerImage, 'Detail Hero Banner', '', 'detail_hero');
      if (Array.isArray(raw.detailPageData.hotels)) {
        raw.detailPageData.hotels.forEach((h: any, idx: number) => {
          add(h.image, `Hotel ${h.name || idx + 1}`, '', `detail_hotel_${idx + 1}`);
        });
      }
    }
  } else if (type === 'blog') {
    add(raw.featuredImage, 'Blog Featured Image', raw.seoSettings?.heroAlt || raw.heroAlt, 'hero');
    if (typeof raw.content === 'string') {
      const imgRegex = /<img[^>]+src=["']([^"']+)["']/gi;
      let m;
      let imgIdx = 1;
      while ((m = imgRegex.exec(raw.content)) !== null) {
        add(m[1], `Blog Body Image ${imgIdx++}`, '', `body_${imgIdx}`);
      }
    }
  } else if (type === 'visa' || type === 'visa_processing') {
    add(raw.featuredImage || raw.imageUrl, 'Visa Featured Image', raw.seoSettings?.heroAlt || raw.heroAlt, 'hero');
    add(raw.bannerImage || raw.bannerBgImage, 'Visa Service Banner', '', 'banner');
  } else if (type === 'destination') {
    add(raw.featuredImage || raw.bannerImage || raw.imageUrl, 'Destination Featured Image', raw.seoSettings?.heroAlt || raw.heroAlt, 'hero');
  } else {
    // Dynamic page
    add(raw.bannerBgImage || pageData.bannerBgImage, 'Page Banner Image', raw.seoSettings?.heroAlt || raw.heroAlt, 'hero');
    let secList = raw.sections ?? pageData.sections;
    if (typeof secList === 'string') {
      try { secList = JSON.parse(secList); } catch {}
    }
    if (Array.isArray(secList)) {
      secList.forEach((sec: any, idx: number) => {
        if (sec.bgImage) add(sec.bgImage, `Section ${idx + 1} Background`, '', `sec_${idx + 1}_bg`);
        if (sec.image) add(sec.image, `Section ${idx + 1} Image`, '', `sec_${idx + 1}_img`);
        if (Array.isArray(sec.images)) {
          sec.images.forEach((img: any, iIdx: number) => {
            const u = typeof img === 'string' ? img : img?.url || img?.src;
            add(u, `Section ${idx + 1} Image ${iIdx + 1}`, '', `sec_${idx + 1}_img_${iIdx + 1}`);
          });
        }
      });
    }
  }

  return images;
}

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
    metaKeywords?: string[] | string;
    bannerBgImage?: string;
    sections?: any;
    seoData?: any;
    raw?: any;
  } | null;
  onSaveSuccess?: (savedData?: any) => void;
}

export default function SeoCenterModal({
  isOpen,
  onClose,
  pageData,
  onSaveSuccess,
}: SeoCenterModalProps) {
  const [activeTab, setActiveTab] = useState<SeoTab>('traditional');

  const mainRef = useRef<HTMLDivElement>(null);
  const isPageEntity = !pageData?.entityType || pageData.entityType === 'page';

  // Form State
  const [metaTitle, setMetaTitle] = useState('');
  const [metaDescription, setMetaDescription] = useState('');
  const [metaKeywords, setMetaKeywords] = useState<string[]>([]);
  const [keywordInput, setKeywordInput] = useState('');
  const [heroAlt, setHeroAlt] = useState('');
  const [ogCardAlt, setOgCardAlt] = useState('');
  const [entityImages, setEntityImages] = useState<EntityImageItem[]>([]);
  const [geoSummary, setGeoSummary] = useState('');
  const [geoClusters, setGeoClusters] = useState('');
  const [aeoFaqs, setAeoFaqs] = useState('');
  const [faqs, setFaqs] = useState<FaqItem[]>([]);
  const [showRawFaqs, setShowRawFaqs] = useState(false);
  const [schemaType, setSchemaType] = useState('WebPage');
  const [jsonLdPayload, setJsonLdPayload] = useState('');
  const [canonicalUrl, setCanonicalUrl] = useState('');
  const [seoOrigin, setSeoOrigin] = useState(() =>
    typeof window !== 'undefined' ? window.location.origin : ''
  );
  const [noIndex, setNoIndex] = useState(false);
  const [noFollow, setNoFollow] = useState(false);
  const [ogImageUrl, setOgImageUrl] = useState('');

  // Preview Mode
  const [previewDevice, setPreviewDevice] = useState<'desktop' | 'mobile'>('desktop');

  // Generation & Save state (All hooks called unconditionally at top)
  const [generatingSection, setGeneratingSection] = useState<string | null>(null);
  const [isGeneratingAll, setIsGeneratingAll] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [saveToast, setSaveToast] = useState('');

  // Smooth scroll handler for tabs
  const scrollToSection = (tabKey: SeoTab, sectionId: string) => {
    setActiveTab(tabKey);
    const targetEl = document.getElementById(sectionId);
    if (targetEl) {
      targetEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const parseFaqsFromString = (str: string): FaqItem[] => {
    if (!str || !str.trim()) return [];
    const result: FaqItem[] = [];
    const regex = /(?:^|\n)\s*(?:Q|Question):\s*(.+?)\s*(?:\n|\r\n)\s*(?:A|Answer):\s*([\s\S]+?)(?=(?:\n\s*(?:Q|Question):|$))/gi;
    let match;
    while ((match = regex.exec(str)) !== null) {
      if (match[1]?.trim() && match[2]?.trim()) {
        result.push({ question: match[1].trim(), answer: match[2].trim() });
      }
    }
    return result;
  };

  const handleFaqChange = (index: number, field: 'question' | 'answer', value: string) => {
    const next = [...faqs];
    next[index] = { ...next[index], [field]: value };
    setFaqs(next);
    const formatted = next.filter(f => f.question || f.answer).map(f => `Q: ${f.question}\nA: ${f.answer}`).join('\n\n');
    setAeoFaqs(formatted);
  };

  const handleAddFaq = () => {
    setFaqs([...faqs, { question: '', answer: '' }]);
  };

  const handleRemoveFaq = (index: number) => {
    const next = faqs.filter((_, i) => i !== index);
    setFaqs(next);
    const formatted = next.filter(f => f.question || f.answer).map(f => `Q: ${f.question}\nA: ${f.answer}`).join('\n\n');
    setAeoFaqs(formatted);
  };

  const normalizeKeywords = (val: any): string[] => {
    if (!val) return [];
    if (Array.isArray(val)) {
      return Array.from(
        new Set(
          val
            .flatMap((item) => (typeof item === 'string' ? item.split(',') : []))
            .map((k) => k.trim().replace(/^#+/, ''))
            .filter(Boolean)
        )
      );
    }
    if (typeof val === 'string') {
      return Array.from(
        new Set(
          val
            .split(',')
            .map((k) => k.trim().replace(/^#+/, ''))
            .filter(Boolean)
        )
      );
    }
    return [];
  };

  const handleAddKeyword = (rawToAdd?: string) => {
    const toProcess = (rawToAdd !== undefined ? rawToAdd : keywordInput).trim();
    if (!toProcess) return;

    const tokens = toProcess
      .split(',')
      .map((t) => t.trim().replace(/^#+/, ''))
      .filter(Boolean);

    if (tokens.length === 0) return;

    setMetaKeywords((prev) => {
      const existingLower = new Set(prev.map((k) => k.toLowerCase()));
      const next = [...prev];
      for (const tok of tokens) {
        if (!existingLower.has(tok.toLowerCase())) {
          existingLower.add(tok.toLowerCase());
          next.push(tok);
        }
      }
      return next;
    });

    if (rawToAdd === undefined) {
      setKeywordInput('');
    }
  };

  const handleRemoveKeyword = (indexToRemove: number) => {
    setMetaKeywords((prev) => prev.filter((_, idx) => idx !== indexToRemove));
  };

  const handleClearAllKeywords = () => {
    setMetaKeywords([]);
  };

  const handleKeywordKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      handleAddKeyword();
    } else if (e.key === ' ') {
      const trimmed = keywordInput.trim();
      if (trimmed && !trimmed.endsWith(',')) {
        e.preventDefault();
        setKeywordInput(`${trimmed}, `);
      } else if (!trimmed) {
        e.preventDefault();
      }
    } else if (e.key === 'Backspace' && !keywordInput && metaKeywords.length > 0) {
      handleRemoveKeyword(metaKeywords.length - 1);
    }
  };

  const getSuggestedKeywords = (): string[] => {
    const title = (pageData?.title || '').trim();
    const type = pageData?.entityType || 'page';

    const base: string[] = [];
    if (title) base.push(title);

    if (type === 'package') {
      base.push(
        'Umrah Packages UK',
        '5-Star Umrah',
        'Hajj 2027',
        'Makkah Hotel',
        'Madinah Hotel',
        'Saudi Visa UK',
        'London Flights',
        'British Hajj Travel UK'
      );
    } else if (type === 'blog') {
      base.push(
        'Pilgrimage Guide',
        'Umrah Tips',
        'Hajj Checklist',
        'Saudi Travel Rules',
        'Ziyarat Guide',
        'British Hajj Travel Blog'
      );
    } else if (type === 'visa' || type === 'visa_processing') {
      base.push(
        'Saudi Visa UK',
        'Umrah eVisa',
        'Saudi Tourist Visa',
        'Visa Processing London',
        'British Hajj Travel Visas'
      );
    } else if (type === 'destination') {
      base.push(
        'Makkah Travel Guide',
        'Madinah Ziyarat',
        'Umrah Destinations',
        'Saudi Arabia Travel',
        'British Hajj Travel UK'
      );
    } else {
      base.push(
        'Umrah Packages UK',
        'Hajj Travel Agency UK',
        'Saudi Visa UK',
        'Flights to Jeddah',
        'British Hajj Travel UK'
      );
    }

    const lowerActive = new Set(metaKeywords.map((k) => k.toLowerCase()));
    return base.filter((kw) => !lowerActive.has(kw.toLowerCase()));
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

  const safeStringValue = (val: any, fallback = ''): string => {
    if (val === null || val === undefined) return fallback;
    if (typeof val === 'string') return val;
    if (Array.isArray(val)) return val.filter(Boolean).map(v => typeof v === 'string' ? v.trim() : JSON.stringify(v)).join(', ');
    if (typeof val === 'object') return Object.values(val).filter(Boolean).join(', ');
    return String(val);
  };

  // Populate data from the entity-specific SEO record
  useEffect(() => {
    let cancelled = false;

    const populate = async () => {
      if (!pageData || !isOpen) return;

      const raw = pageData.raw || pageData;
      const entityType = pageData.entityType || 'page';
      const pageTitle = pageData.title || raw.title || 'British Hajj Travel UK';

      let configuredOrigin = typeof window !== 'undefined' ? window.location.origin : '';
      try {
        const siteSettings = await getSeoIntelligenceSettings();
        if (siteSettings?.canonicalSiteUrl && typeof window !== 'undefined' && !window.location.hostname.includes('localhost') && window.location.hostname !== '127.0.0.1') {
          configuredOrigin = window.location.origin;
        } else if (!configuredOrigin && siteSettings?.siteEnvironment) {
          configuredOrigin = siteSettings.siteEnvironment === 'production'
            ? 'https://www.britishhajtravel.com'
            : 'https://new.britishhajtravel.com';
        }
      } catch (error) {
        console.warn('Could not load SEO environment; using current browser origin.', error);
      }

      let existingSeo: Record<string, any> = { ...(raw.seoSettings || {}), ...(pageData.seoData || {}) };
      try {
        const storedSeo = await getEntitySeoAction(entityType, pageData.id);
        if (storedSeo && typeof storedSeo === 'object') {
          existingSeo = { ...existingSeo, ...storedSeo };
        }
      } catch (err) {
        console.warn('SEO entity lookup failed; using data supplied by the admin screen.', err);
      }

      if (cancelled) return;
      setSeoOrigin(configuredOrigin);

      const genuinePublicUrl = buildEntityUrl(entityType, raw, configuredOrigin);

      setMetaTitle(
        existingSeo.metaTitle ||
        pageData.metaTitle ||
        generateOptimalTitle(pageTitle)
      );

      setMetaDescription(
        existingSeo.metaDescription ||
        pageData.metaDescription ||
        generateOptimalDescription(pageTitle)
      );

      const rawKws =
        existingSeo.metaKeywords ||
        existingSeo.metaKeyword ||
        existingSeo.keywords ||
        pageData.metaKeywords ||
        raw.metaKeywords ||
        [];
      setMetaKeywords(normalizeKeywords(rawKws));

      setHeroAlt(
        existingSeo.heroAlt ||
        `Official visual illustration and hero presentation for ${pageTitle} at British Hajj Travel UK`
      );

      setOgCardAlt(
        existingSeo.ogCardAlt ||
        `Official social share card banner for ${pageTitle} at British Hajj Travel UK`
      );

      // Harvest genuine entity images
      const extractedImages = extractEntityImages(entityType, pageData);
      const savedAlts = existingSeo.imageAlts || raw.seoSettings?.imageAlts || {};
      const mergedImages = extractedImages.map((img) => ({
        ...img,
        alt: savedAlts[img.key] || savedAlts[img.url] || img.alt,
      }));
      setEntityImages(mergedImages);

      setGeoSummary(
        safeStringValue(
          existingSeo.geoSummary,
          `Comprehensive official overview of ${pageTitle} services, Umrah packages, hotel reservations, and visa processing presented by British Hajj Travel UK.`
        )
      );

      setGeoClusters(
        safeStringValue(
          existingSeo.geoClusters,
          `British Hajj Travel UK, Umrah Packages, Hajj Packages, Saudi Visa, Flights, Luxury Hotels, UK Travel Agency`
        )
      );

      const rawAeoFaqs = existingSeo.aeoFaqs ||
        `Q: What is the main focus of ${pageTitle} at British Hajj Travel UK?\nA: This page provides official guidance, pricing, and booking details regarding ${pageTitle}.\n\nQ: How can I book packages for ${pageTitle}?\nA: Visit our official website contact section or request a free quote online.`;
      setAeoFaqs(rawAeoFaqs);

      let initialFaqs: FaqItem[] = [];
      if (Array.isArray(existingSeo.faqs) && existingSeo.faqs.length > 0) {
        initialFaqs = existingSeo.faqs.map((f: any) => ({
          question: String(f.question || '').trim(),
          answer: String(f.answer || '').trim(),
        })).filter((f: any) => f.question && f.answer);
      } else if (existingSeo.aeoFaqs) {
        initialFaqs = parseFaqsFromString(existingSeo.aeoFaqs);
      }

      if (initialFaqs.length === 0) {
        if (entityType === 'visa' || entityType === 'visa_processing') {
          initialFaqs = [
            {
              question: `How long does ${pageTitle} processing take?`,
              answer: `Standard processing for ${pageTitle} is approximately 3-5 business days through British Hajj Travel UK.`,
            },
            {
              question: `Can British passport holders apply for ${pageTitle}?`,
              answer: `Yes, British Hajj Travel UK specializes in assisting UK citizens and residents with ${pageTitle} applications.`,
            },
          ];
        } else {
          initialFaqs = [
            {
              question: `What is the main focus of ${pageTitle} at British Hajj Travel UK?`,
              answer: `This page provides official guidance, pricing, and booking details regarding ${pageTitle}.`,
            },
            {
              question: `How can I book packages for ${pageTitle}?`,
              answer: `Visit our official website contact section or request a free quote online.`,
            },
          ];
        }
      }
      setFaqs(initialFaqs);

      const defaultSchema =
        entityType === 'package'
          ? 'TouristTrip'
          : entityType === 'blog'
            ? 'Article'
            : entityType === 'visa' || entityType === 'visa_processing'
              ? 'GovernmentService'
              : 'WebPage';

      setSchemaType(existingSeo.schemaType || defaultSchema);

      let initialSchema: any;
      if (entityType === 'package') {
        const startingPrice = raw.startingPrice || '1495.00';
        const itineraryList: any[] = [];
        if (raw.cardData?.makkahHotel?.name) {
          itineraryList.push({
            '@type': 'TouristAttraction',
            name: 'Makkah Al-Mukarramah',
            description: `5-Star Hospitality: ${raw.cardData.makkahHotel.name} with direct prayer courtyard access`,
          });
        }
        if (raw.cardData?.madinahHotel?.name) {
          itineraryList.push({
            '@type': 'TouristAttraction',
            name: 'Al-Madinah Al-Munawwarah',
            description: `5-Star Hospitality: ${raw.cardData.madinahHotel.name} adjacent to the Prophet's Mosque`,
          });
        }

        initialSchema = {
          '@context': 'https://schema.org',
          '@type': 'TouristTrip',
          name: `${pageTitle} | British Hajj Travel UK`,
          description: pageData.metaDescription || raw.shortDescription || `Official ${pageTitle} from the UK. Verified visas, luxury hotel stays, return flights & 24/7 dedicated support.`,
          url: genuinePublicUrl,
          touristType: 'Pilgrim',
          provider: {
            '@type': 'TravelAgency',
            name: 'British Hajj Travel UK',
            url: configuredOrigin,
            logo: `${configuredOrigin}/img/logo.png`,
            address: {
              '@type': 'PostalAddress',
              addressCountry: 'GB',
            },
          },
          offers: {
            '@type': 'Offer',
            price: String(startingPrice),
            priceCurrency: 'GBP',
            availability: 'https://schema.org/InStock',
            url: genuinePublicUrl,
          },
          ...(itineraryList.length > 0 ? { itinerary: itineraryList } : {}),
        };
      } else if (entityType === 'blog') {
        initialSchema = {
          '@context': 'https://schema.org',
          '@type': 'Article',
          headline: pageTitle,
          description: pageData.metaDescription || raw.excerpt || `Official article on ${pageTitle} by British Hajj Travel UK.`,
          url: genuinePublicUrl,
          image: raw.featuredImage || `${configuredOrigin}/img/logo.png`,
          datePublished: raw.publishedAt || raw.createdAt || new Date().toISOString(),
          author: {
            '@type': 'Organization',
            name: 'British Hajj Travel UK',
            url: configuredOrigin,
          },
          publisher: {
            '@type': 'Organization',
            name: 'British Hajj Travel UK',
            url: configuredOrigin,
            logo: `${configuredOrigin}/img/logo.png`,
          },
        };
      } else if (entityType === 'visa' || entityType === 'visa_processing') {
        initialSchema = {
          '@context': 'https://schema.org',
          '@type': 'GovernmentService',
          name: `${pageTitle} | British Hajj Travel UK`,
          serviceType: 'Saudi Visa Application & Processing',
          description: pageData.metaDescription || `Official UK assistance and submission services for ${pageTitle}.`,
          url: genuinePublicUrl,
          provider: {
            '@type': 'TravelAgency',
            name: 'British Hajj Travel UK',
            url: configuredOrigin,
            logo: `${configuredOrigin}/img/logo.png`,
          },
        };
      } else {
        initialSchema = {
          '@context': 'https://schema.org',
          '@type': existingSeo.schemaType || 'WebPage',
          name: `${pageTitle} | British Hajj Travel UK`,
          description:
            pageData.metaDescription ||
            existingSeo.metaDescription ||
            `Official ${pageTitle} packages and travel services provided by British Hajj Travel UK.`,
          url: genuinePublicUrl,
          publisher: {
            '@type': 'Organization',
            name: 'British Hajj Travel UK',
            url: configuredOrigin,
            logo: `${configuredOrigin}/img/logo.png`,
          },
        };
      }

      setJsonLdPayload(
        typeof existingSeo.jsonLdPayload === 'string' && existingSeo.jsonLdPayload.trim()
          ? existingSeo.jsonLdPayload
          : JSON.stringify(initialSchema, null, 2)
      );
      setCanonicalUrl(normalizeCanonicalUrlInput(existingSeo.canonicalUrl) || genuinePublicUrl);
      setNoIndex(Boolean(existingSeo.noIndex));
      setNoFollow(Boolean(existingSeo.noFollow));
      setOgImageUrl(
        existingSeo.ogImageUrl ||
        pageData.bannerBgImage ||
        raw.featuredImage ||
        raw.bannerBgImage ||
        ''
      );
    };

    populate();
    return () => {
      cancelled = true;
    };
  }, [pageData, isOpen]);

  const buildGenerationContext = (customExisting?: Record<string, string>): SeoGenerationContext => {
    const raw = pageData?.raw || pageData || {};
    const entityType = pageData?.entityType || 'page';
    const pageTitle = pageData?.title || raw.title || 'British Hajj Travel UK';
    const slug = pageData?.slug || raw.slug || '/';
    const normalizedSlug = slug === '/' ? '/' : slug.startsWith('/') ? slug : `/${slug}`;
    const genuinePublicUrl = buildEntityUrl(entityType, raw, seoOrigin);

    return {
      entityType,
      pageTitle,
      pageSlug: normalizedSlug,
      metaDescription: metaDescription || pageData?.metaDescription || undefined,
      heroImageUrl: pageData?.bannerBgImage || raw.featuredImage || raw.bannerBgImage || undefined,
      ogImageUrl: ogImageUrl || pageData?.bannerBgImage || raw.featuredImage || undefined,
      schemaType: schemaType || 'WebPage',
      canonicalUrl: canonicalUrl || genuinePublicUrl,
      packageDetails: entityType === 'package' ? {
        startingPrice: raw.startingPrice ? String(raw.startingPrice) : undefined,
        currency: 'GBP',
        durationDays: raw.durationDays ? Number(raw.durationDays) : undefined,
        makkahHotel: raw.cardData?.makkahHotel?.name,
        madinahHotel: raw.cardData?.madinahHotel?.name,
        shortDescription: raw.shortDescription,
      } : undefined,
      blogDetails: entityType === 'blog' ? {
        excerpt: raw.excerpt,
        author: raw.author,
        publishedAt: raw.publishedAt || raw.createdAt,
      } : undefined,
      visaDetails: (entityType === 'visa' || entityType === 'visa_processing') ? {
        price: raw.price ? String(raw.price) : undefined,
        processingTime: raw.processingTime,
        serviceType: raw.serviceType || 'Saudi Visa',
      } : undefined,
      existingContent: customExisting || {
        metaTitle,
        metaDescription,
        metaKeywords: metaKeywords.join(', '),
        heroAlt,
        ogCardAlt,
        geoSummary,
        geoClusters,
        aeoFaqs,
      },
      siteContext: {
        brandName: 'British Hajj Travel UK',
        domain: seoOrigin,
        industry: 'Licensed Umrah & Hajj pilgrimage operator, flights, and Saudi visa services in the UK',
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

  const handleExtractKeywords = async () => {
    if (!pageData) return;
    setGeneratingSection('keywords');
    try {
      const res = await extractEntityKeywordsAction(pageData.entityType || 'page', pageData.id);
      if (res.success && Array.isArray(res.keywords) && res.keywords.length > 0) {
        setMetaKeywords(normalizeKeywords(res.keywords));
        setSaveToast(`✓ Extracted ${res.keywords.length} keywords from "${pageData.title}" page content!`);
        setTimeout(() => setSaveToast(''), 3500);
      }
    } catch (err) {
      console.warn('Keyword extraction error:', err);
      setSaveToast('Could not extract keywords from page content.');
      setTimeout(() => setSaveToast(''), 3500);
    } finally {
      setGeneratingSection(null);
    }
  };

  const handleGenerateAltTexts = async () => {
    if (!pageData) return;
    setGeneratingSection('alt');
    const title = pageData.title || 'British Hajj Travel UK';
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
      setEntityImages(prev => prev.map(img => ({
        ...img,
        alt: `${img.label} - ${title} | British Hajj Travel UK`,
      })));
    } catch (err) {
      console.warn('Alt Texts generation error:', err);
      setHeroAlt(`High resolution hero image illustrating ${title} for British Hajj Travel UK`);
      setOgCardAlt(`Official social card image for ${title} package offerings`);
      setEntityImages(prev => prev.map(img => ({
        ...img,
        alt: `${img.label} - ${title} | British Hajj Travel UK`,
      })));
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
      const res = await generateOrFetchEntityFaqsAction(pageData.entityType || 'page', pageData.id);
      if (res.success && Array.isArray(res.faqs) && res.faqs.length > 0) {
        setAeoFaqs(res.formattedFaqs);
        setFaqs(res.faqs);
        setSaveToast(
          res.source === 'existing'
            ? `✓ Fetched ${res.faqs.length} existing FAQs from "${pageData.title}"!`
            : `✓ Generated ${res.faqs.length} AEO FAQs from "${pageData.title}" page content!`
        );
        setTimeout(() => setSaveToast(''), 4000);
      }
    } catch (err) {
      console.warn('AEO generation error:', err);
      const title = pageData.title || 'British Hajj Travel UK';
      const fallbackFaqs = `Q: What is included in ${title} at British Hajj Travel UK?\nA: This package includes verified visa assistance, round-trip flight bookings, 5-star hotel accommodations in Makkah and Madinah, and reliable ground transfers with guided support throughout your journey.\n\nQ: What is the cost of ${title} packages?\nA: Package pricing varies depending on travel dates, airline choice, and room occupancy. Contact our UK travel team for an itemized and transparent quotation with zero hidden fees.\n\nQ: How can I book or apply for ${title}?\nA: You can easily reserve your spot by submitting an online inquiry on our official website, calling our customer care desk, or visiting our UK travel team.\n\nQ: What are the eligibility and document requirements for ${title}?\nA: British travelers require a valid passport with at least six months validity, passport-sized photographs, and required immunization records as mandated by Saudi authorities.\n\nQ: Why choose British Hajj Travel UK for ${title}?\nA: We are an authorized and licensed pilgrimage provider offering decade-long experience, dedicated 24/7 on-ground assistance, and curated five-star hospitality for British pilgrims.`;
      setAeoFaqs(fallbackFaqs);
      setFaqs(parseFaqsFromString(fallbackFaqs));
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
    const raw = pageData.raw || pageData;
    const entityType = pageData.entityType || 'page';
    const genuinePublicUrl = buildEntityUrl(entityType, raw, seoOrigin);
    try {
      const ctx = buildGenerationContext();
      const res = await generateSeoSectionAction('technical', ctx);
      if (res.success && res.data) {
        setCanonicalUrl(genuinePublicUrl);
        if (typeof res.data.noIndex === 'boolean') setNoIndex(res.data.noIndex);
      }
    } catch {
      setCanonicalUrl(genuinePublicUrl);
      setNoIndex(false);
    } finally {
      setGeneratingSection(null);
    }
  };

  // Live category checks in real time with type safety
  const safeStr = (v: any) => {
    if (typeof v === 'string') return v.trim();
    if (Array.isArray(v)) return v.filter(Boolean).join(', ').trim();
    if (!v) return '';
    return String(v).trim();
  };

  const titleStr = safeStr(metaTitle);
  const descStr = safeStr(metaDescription);
  const heroAltStr = safeStr(heroAlt);
  const ogAltStr = safeStr(ogCardAlt);
  const geoSummaryStr = safeStr(geoSummary);
  const geoClustersStr = safeStr(geoClusters);
  const aeoFaqsStr = safeStr(aeoFaqs);
  const canonicalUrlStr = safeStr(canonicalUrl);

  const isTitleOk = titleStr.length >= 20 && titleStr.length <= 70;
  const isDescOk = descStr.length >= 50 && descStr.length <= 165;
  const isTraditionalOk = isTitleOk && isDescOk;
  const traditionalScore = Math.round(
    (isTitleOk ? 50 : titleStr.length > 0 ? Math.min(40, titleStr.length) : 0) +
    (isDescOk ? 50 : descStr.length > 0 ? Math.min(40, Math.round(descStr.length / 2)) : 0)
  );

  const isHeroAltOk = heroAltStr.length >= 8;
  const isOgAltOk = ogAltStr.length >= 8;
  const isAltOk = isHeroAltOk && isOgAltOk;
  const altScore = (isHeroAltOk ? 50 : heroAltStr.length > 0 ? 25 : 0) +
    (isOgAltOk ? 50 : ogAltStr.length > 0 ? 25 : 0);

  const isGeoOk = geoSummaryStr.length >= 20 && geoClustersStr.length >= 5;
  const geoScore = (geoSummaryStr.length >= 20 ? 50 : geoSummaryStr.length > 0 ? 25 : 0) +
    (geoClustersStr.length >= 5 ? 50 : geoClustersStr.length > 0 ? 25 : 0);

  const isAeoOk = aeoFaqsStr.length >= 30 && aeoFaqsStr.includes('Q:');
  const aeoScore = isAeoOk ? 100 : aeoFaqsStr.length > 20 ? 50 : 0;
  const aeoGeoScore = Math.round((geoScore + aeoScore) / 2);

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
      } else if (type === 'TravelAgency' || type === 'Product' || type === 'Organization' || type === 'WebPage' || type === 'TouristTrip' || type === 'Trip' || type === 'GovernmentService') {
        isSchemaOk = Boolean(parsedSchema.name && (parsedSchema.url || parsedSchema.description));
      } else if (type === 'Article') {
        isSchemaOk = Boolean(parsedSchema.headline || parsedSchema.name);
      } else {
        isSchemaOk = true;
      }
    }
  } catch {
    isSchemaOk = false;
  }
  const schemaScore = isSchemaOk ? 100 : jsonLdPayload.trim().length > 20 ? 40 : 0;

  const isTechnicalOk = Boolean(canonicalUrlStr && canonicalUrlStr.length >= 8);
  const technicalScore = isTechnicalOk ? 100 : 40;

  // Dynamic Overall Score (0 to 100)
  let overallScore = 0;
  if (isTitleOk) overallScore += 20;
  else if (titleStr.length > 0) overallScore += 10;

  if (isDescOk) overallScore += 20;
  else if (descStr.length > 0) overallScore += 10;

  if (isHeroAltOk) overallScore += 10;
  if (isOgAltOk) overallScore += 10;
  if (isGeoOk) overallScore += 10;
  if (isAeoOk) overallScore += 10;
  if (isSchemaOk) overallScore += 15;
  if (isTechnicalOk) overallScore += 5;
  overallScore = Math.min(100, Math.max(overallScore, 20));

  // Dynamic Real-time Action Items and Audit Checklist
  const criticalIssues: { text: string; category: string; tab: SeoTab }[] = [];
  const warningIssues: { text: string; category: string; tab: SeoTab }[] = [];
  const passedChecks: { text: string; category: string }[] = [];

  if (!isTitleOk) {
    criticalIssues.push({
      text: titleStr.length === 0
        ? 'Meta Title is missing'
        : `Meta Title length (${titleStr.length}/60 chars) needs tuning`,
      category: 'Traditional SEO',
      tab: 'traditional',
    });
  } else {
    passedChecks.push({ text: `Meta Title is optimally formatted (${titleStr.length} chars)`, category: 'Traditional SEO' });
  }

  if (!isDescOk) {
    criticalIssues.push({
      text: descStr.length === 0
        ? 'Meta Description is missing'
        : `Meta Description length (${descStr.length}/160 chars) needs tuning`,
      category: 'Traditional SEO',
      tab: 'traditional',
    });
  } else {
    passedChecks.push({ text: `Meta Description is optimally formatted (${descStr.length} chars)`, category: 'Traditional SEO' });
  }

  if (metaKeywords.length === 0) {
    warningIssues.push({
      text: 'Meta Keywords not defined — Recommended (3-8 target queries) for indexation tags',
      category: 'Traditional SEO',
      tab: 'traditional',
    });
  } else {
    passedChecks.push({ text: `Meta Keywords configured (${metaKeywords.length} target search tags defined)`, category: 'Traditional SEO' });
  }

  if (!isHeroAltOk) {
    criticalIssues.push({
      text: 'Hero Image Alt text missing — Required for search crawler indexation & accessibility',
      category: 'Alt Texts',
      tab: 'alt',
    });
  } else {
    passedChecks.push({ text: 'Hero Image Alt text is descriptive and accessible', category: 'Alt Texts' });
  }

  if (!isSchemaOk) {
    criticalIssues.push({
      text: 'JSON-LD Schema missing or invalid JSON structured entity markup',
      category: 'JSON-LD Schema',
      tab: 'schema',
    });
  } else {
    passedChecks.push({ text: `JSON-LD Schema is valid ${schemaType} structured entity markup`, category: 'JSON-LD Schema' });
  }

  if (!isOgAltOk) {
    warningIssues.push({
      text: 'Social OG Card Alt text missing — Recommended for high CTR social shares',
      category: 'Alt Texts',
      tab: 'alt',
    });
  } else {
    passedChecks.push({ text: 'Social OG Card Alt text configured for social previews', category: 'Alt Texts' });
  }

  if (!isGeoOk) {
    warningIssues.push({
      text: 'GEO Generative AI contextual overview & semantic clusters incomplete',
      category: 'GEO Search',
      tab: 'geo',
    });
  } else {
    passedChecks.push({ text: 'GEO Knowledge graph semantic context & entity clusters defined', category: 'GEO Search' });
  }

  if (!isAeoOk) {
    warningIssues.push({
      text: 'AEO Voice Search Q&A FAQ pairs not formatted with "Q:" and "A:"',
      category: 'AEO Search',
      tab: 'aeo',
    });
  } else {
    passedChecks.push({ text: 'AEO Voice Search & conversational answer pairs structured', category: 'AEO Search' });
  }

  if (!isTechnicalOk) {
    warningIssues.push({
      text: 'Canonical URL is missing or malformed',
      category: 'Technical SEO',
      tab: 'technical',
    });
  } else {
    passedChecks.push({ text: `Canonical URL configured (${canonicalUrl})`, category: 'Technical SEO' });
  }

  if (!isOpen || !pageData) return null;

  const handleGenerateAll = async () => {
    if (!pageData || isGeneratingAll) return;
    setIsGeneratingAll(true);
    setSaveToast('⚡ Auto-generating complete SEO suite...');

    try {
      const raw = pageData.raw || pageData;
      const entityType = pageData.entityType || 'page';
      const title = pageData.title || raw.title || 'British Hajj Travel UK';
      const genuinePublicUrl = buildEntityUrl(entityType, raw, seoOrigin);

      // 1. Traditional Meta
      const optTitle = generateOptimalTitle(title);
      const optDesc = generateOptimalDescription(title);
      setMetaTitle(optTitle);
      setMetaDescription(optDesc);
      if (metaKeywords.length === 0) {
        try {
          const kwRes = await extractEntityKeywordsAction(entityType, pageData.id);
          if (kwRes.success && Array.isArray(kwRes.keywords) && kwRes.keywords.length > 0) {
            setMetaKeywords(normalizeKeywords(kwRes.keywords));
          } else {
            setMetaKeywords(getSuggestedKeywords().slice(0, 6));
          }
        } catch {
          setMetaKeywords(getSuggestedKeywords().slice(0, 6));
        }
      }

      // 2. Alt Texts
      const optHeroAlt = `Official visual illustration and hero presentation for ${title} at British Hajj Travel UK`;
      const optOgAlt = `Official social share card banner for ${title} package offerings at British Hajj Travel UK`;
      setHeroAlt(optHeroAlt);
      setOgCardAlt(optOgAlt);
      setEntityImages(prev => prev.map(img => ({
        ...img,
        alt: `${img.label} - ${title} | British Hajj Travel UK`,
      })));

      // 3. GEO
      setGeoSummary(`Comprehensive official overview of ${title} travel solutions, Umrah packages, verified visa processing, and luxury hotel accommodations presented by British Hajj Travel UK.`);
      setGeoClusters(`${title}, British Hajj Travel UK, Umrah Packages 2026, Hajj Travel, UK Saudi Visas, London Umrah Agency`);

      // 4. AEO (Fetch existing page FAQs first, or generate >=5 from page content)
      try {
        const aeoRes = await generateOrFetchEntityFaqsAction(entityType, pageData.id);
        if (aeoRes.success && Array.isArray(aeoRes.faqs) && aeoRes.faqs.length > 0) {
          setAeoFaqs(aeoRes.formattedFaqs);
          setFaqs(aeoRes.faqs);
        } else {
          throw new Error('Empty AEO response');
        }
      } catch {
        const priceText = raw.startingPrice
          ? `Packages start from £${raw.startingPrice} per person with multiple hotel occupancy tiers.`
          : `Package pricing varies depending on travel dates, airline choice, and room occupancy. Contact our UK office for an itemized and transparent quotation with zero hidden fees.`;

        const genAeoFaqs = `Q: What is included in ${title} at British Hajj Travel UK?\nA: This package includes verified visa assistance, round-trip flight bookings, 5-star hotel accommodations in Makkah and Madinah, and reliable ground transfers with guided support throughout your journey.\n\nQ: What is the cost of ${title} packages?\nA: ${priceText}\n\nQ: How can I book or apply for ${title}?\nA: You can easily reserve your spot by submitting an online inquiry on our official website, calling our customer care desk, or speaking with our UK travel advisors.\n\nQ: What are the eligibility and document requirements for ${title}?\nA: British travelers require a valid passport with at least six months validity, passport-sized photographs, and required immunization records as mandated by Saudi authorities.\n\nQ: Why choose British Hajj Travel UK for ${title}?\nA: We are an authorized and licensed pilgrimage provider offering decade-long experience, dedicated 24/7 on-ground assistance, and curated five-star hospitality for British pilgrims.`;
        setAeoFaqs(genAeoFaqs);
        setFaqs(parseFaqsFromString(genAeoFaqs));
      }

      // 5. JSON-LD Schema
      let defaultSchemaType = 'WebPage';
      let defaultSchema: any;

      if (entityType === 'package') {
        defaultSchemaType = 'TouristTrip';
        const startingPrice = raw.startingPrice || '1495.00';
        const itineraryList: any[] = [];
        if (raw.cardData?.makkahHotel?.name) {
          itineraryList.push({
            '@type': 'TouristAttraction',
            name: 'Makkah Al-Mukarramah',
            description: `5-Star Hospitality: ${raw.cardData.makkahHotel.name} with direct prayer courtyard access`,
          });
        }
        if (raw.cardData?.madinahHotel?.name) {
          itineraryList.push({
            '@type': 'TouristAttraction',
            name: 'Al-Madinah Al-Munawwarah',
            description: `5-Star Hospitality: ${raw.cardData.madinahHotel.name} adjacent to the Prophet's Mosque`,
          });
        }

        const rawPkgSchema = {
          '@context': 'https://schema.org',
          '@type': 'TouristTrip',
          name: `${title} | British Hajj Travel UK`,
          description: optDesc,
          url: genuinePublicUrl,
          touristType: 'Pilgrim',
          provider: {
            '@type': 'TravelAgency',
            name: 'British Hajj Travel UK',
            url: seoOrigin,
            logo: `${seoOrigin}/img/logo.png`,
            address: {
              '@type': 'PostalAddress',
              addressCountry: 'GB',
            },
          },
          offers: {
            '@type': 'Offer',
            price: String(startingPrice),
            priceCurrency: 'GBP',
            availability: 'https://schema.org/InStock',
            url: genuinePublicUrl,
          },
          ...(itineraryList.length > 0 ? { itinerary: itineraryList } : {}),
        };
        try {
          defaultSchema = await normalizePackageSchemaAction(pageData.id, rawPkgSchema);
        } catch {
          defaultSchema = rawPkgSchema;
        }
      } else if (entityType === 'blog') {
        defaultSchemaType = 'Article';
        defaultSchema = {
          '@context': 'https://schema.org',
          '@type': 'Article',
          headline: title,
          description: optDesc,
          url: genuinePublicUrl,
          image: raw.featuredImage || `${seoOrigin}/img/logo.png`,
          datePublished: raw.publishedAt || raw.createdAt || new Date().toISOString(),
          author: {
            '@type': 'Organization',
            name: 'British Hajj Travel UK',
            url: seoOrigin,
          },
          publisher: {
            '@type': 'Organization',
            name: 'British Hajj Travel UK',
            url: seoOrigin,
            logo: `${seoOrigin}/img/logo.png`,
          },
        };
      } else if (entityType === 'visa' || entityType === 'visa_processing') {
        defaultSchemaType = 'GovernmentService';
        defaultSchema = {
          '@context': 'https://schema.org',
          '@type': 'GovernmentService',
          name: `${title} | British Hajj Travel UK`,
          serviceType: 'Saudi Visa Application & Processing',
          description: optDesc,
          url: genuinePublicUrl,
          provider: {
            '@type': 'TravelAgency',
            name: 'British Hajj Travel UK',
            url: seoOrigin,
            logo: `${seoOrigin}/img/logo.png`,
          },
        };
      } else {
        defaultSchemaType = 'WebPage';
        defaultSchema = {
          '@context': 'https://schema.org',
          '@type': 'WebPage',
          name: `${title} | British Hajj Travel UK`,
          description: optDesc,
          url: genuinePublicUrl,
          publisher: {
            '@type': 'Organization',
            name: 'British Hajj Travel UK',
            url: seoOrigin,
            logo: `${seoOrigin}/img/logo.png`,
          },
        };
      }

      setSchemaType(defaultSchemaType);
      setJsonLdPayload(JSON.stringify(defaultSchema, null, 2));

      // 6. Technical
      setCanonicalUrl(genuinePublicUrl);
      setNoIndex(false);

      setSaveToast('✓ Complete SEO generated! Alt texts, Schema & Meta are now 100% active. Click Save All SEO to persist.');
      setTimeout(() => setSaveToast(''), 5000);
    } catch (e) {
      console.warn('handleGenerateAll failed:', e);
    } finally {
      setIsGeneratingAll(false);
    }
  };

  const handleSaveSeo = async () => {
    setIsSaving(true);
    setSaveToast('');

    const normalizedCanonical = normalizeCanonicalUrlInput(canonicalUrl);
    if (normalizedCanonical !== canonicalUrl) {
      setCanonicalUrl(normalizedCanonical);
    }

    const imageAlts: Record<string, string> = {};
    entityImages.forEach((img) => {
      if (img.alt) imageAlts[img.key] = img.alt;
    });

    const seoPayload = {
      metaTitle,
      metaDescription,
      metaKeywords: metaKeywords.join(', '),
      metaKeywordsList: metaKeywords,
      heroAlt,
      ogCardAlt,
      imageAlts,
      geoSummary,
      geoClusters,
      aeoFaqs,
      faqs: faqs.filter(f => f.question.trim() && f.answer.trim()),
      schemaType,
      jsonLdPayload,
      canonicalUrl: normalizedCanonical,
      noIndex,
      noFollow,
      ogImageUrl,
      score: overallScore,
      updatedAt: new Date().toISOString(),
    };

    try {
      const entityType = pageData.entityType || 'page';
      const result = await saveEntitySeoAction(entityType, pageData.id, seoPayload);
      if (!result.success) {
        throw new Error(result.error || 'Failed to save SEO configuration.');
      }

      if (entityType === 'package') {
        const saved = await getEntitySeoAction('package', pageData.id).catch(() => null);
        const savedJsonLd = saved && 'jsonLdPayload' in saved ? saved.jsonLdPayload : null;
        if (typeof savedJsonLd === 'string' && savedJsonLd) setJsonLdPayload(savedJsonLd);
      }

      setSaveToast(`✓ SEO saved successfully in database for ${entityType} #${pageData.id}!`);
      if (onSaveSuccess) onSaveSuccess(seoPayload);
      setTimeout(() => setSaveToast(''), 3500);
    } catch (err: any) {
      setSaveToast(`✗ Error saving to DB: ${err?.message || 'Operation failed'}`);
      setTimeout(() => setSaveToast(''), 5000);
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
              <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-primary to-amber-500 flex items-center justify-center text-white shadow-md shadow-primary/30 shrink-0">
                <Sliders className="w-4 h-4" />
              </div>
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <h2 className="text-sm font-black text-primary m-0 tracking-tight">SEO Center</h2>
                  <span className="text-slate-400 text-xs font-medium">— Editing:</span>
                  <span className="text-xs font-bold text-emerald-300 bg-emerald-950/80 border border-emerald-700/60 px-2.5 py-0.5 rounded-full">
                    {pageData.title}
                  </span>
                  <span className="text-[9px] font-black uppercase tracking-wider text-amber-300 bg-amber-500/20 border border-amber-400/40 px-2 py-0.5 rounded-md">
                    Next-Gen Intelligence
                  </span>
                </div>
                <p className="text-[10px] text-slate-500 m-0 mt-0.5">
                  Real-time automated diagnostic health &amp; AI search engine indexability suite
                </p>
              </div>
            </div>

            {/* Top Actions */}
            <div className="flex items-center gap-2 shrink-0">
              {/* Auto-Generate Complete SEO */}
              <button
                type="button"
                onClick={handleGenerateAll}
                disabled={isGeneratingAll || isSaving}
                className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-600 hover:to-amber-700 text-white text-xs font-black transition-all cursor-pointer shadow-sm border border-amber-400/40 shrink-0"
                title="Auto-generate complete metadata, Alt texts, GEO, AEO, and JSON-LD Schema simultaneously"
              >
                {isGeneratingAll ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-white" />
                    <span>Generating Complete SEO...</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="w-3.5 h-3.5 text-yellow-200" />
                    <span>⚡ Auto-Generate Complete SEO</span>
                  </>
                )}
              </button>

              {/* Live Preview Button */}
              <button
                type="button"
                onClick={() => scrollToSection('score', 'seo-sec-score')}
                className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 text-xs font-bold transition-colors cursor-pointer"
              >
                <Eye className="w-3.5 h-3.5 text-slate-400" />
                <span>Live Preview</span>
              </button>

              {/* Save Button */}
              <button
                type="button"
                onClick={handleSaveSeo}
                disabled={isSaving || isGeneratingAll}
                className="flex items-center gap-1.5 px-4 py-1.5 rounded-full bg-primary hover:bg-emerald-700 text-white text-xs font-extrabold transition-colors cursor-pointer shadow-xs border border-primary/40"
              >
                {isSaving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                <span>Save All SEO</span>
              </button>

              {/* Close Modal Button */}
              <button
                type="button"
                onClick={onClose}
                className="p-1.5 rounded-full text-white bg-red-600 hover:bg-red-700 transition-colors cursor-pointer border-none ml-1"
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
              <button type="button" onClick={() => setSaveToast('')} className="text-white hover:opacity-80 cursor-pointer">
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* ── Main Body Split: Left Sidebar Nav + Right Panel Content ── */}
          <div className="flex-1 flex overflow-hidden">
            {/* Left Navigation Sidebar Tabs */}
            <aside className="w-60 min-w-[240px] bg-white border-r border-slate-200 p-4 space-y-1.5 overflow-y-auto shrink-0">
              <div className="text-[10px] font-extrabold uppercase tracking-wider text-slate-400 px-3 pb-2">
                SEO Categories
              </div>

              <button
                type="button"
                onClick={() => scrollToSection('traditional', 'seo-sec-traditional')}
                className={`w-full flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl text-xs font-bold transition-all text-left border cursor-pointer ${activeTab === 'traditional'
                  ? 'bg-primary text-white border-primary shadow-md'
                  : 'text-slate-700 border-transparent hover:bg-slate-100'
                  }`}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <Search className={`w-3.5 h-3.5 shrink-0 ${activeTab === 'traditional' ? 'text-white' : 'text-primary'}`} />
                  <span className="truncate">Traditional SEO</span>
                </div>
                <span className={`text-[9px] font-black px-1.5 py-0.5 rounded-full shrink-0 ${activeTab === 'traditional'
                  ? 'bg-white/20 text-white'
                  : isTraditionalOk
                    ? 'bg-emerald-100 text-emerald-800'
                    : 'bg-amber-100 text-amber-800'
                  }`}>
                  {isTraditionalOk ? '✓ 100%' : `${traditionalScore}%`}
                </span>
              </button>

              <button
                type="button"
                onClick={() => scrollToSection('alt', 'seo-sec-alt')}
                className={`w-full flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl text-xs font-bold transition-all text-left border cursor-pointer ${activeTab === 'alt'
                  ? 'bg-primary text-white border-primary shadow-md'
                  : 'text-slate-700 border-transparent hover:bg-slate-100'
                  }`}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <ImageIcon className={`w-3.5 h-3.5 shrink-0 ${activeTab === 'alt' ? 'text-white' : 'text-sky-600'}`} />
                  <span className="truncate">Alt Texts</span>
                </div>
                <span className={`text-[9px] font-black px-1.5 py-0.5 rounded-full shrink-0 ${activeTab === 'alt'
                  ? 'bg-white/20 text-white'
                  : isAltOk
                    ? 'bg-emerald-100 text-emerald-800'
                    : 'bg-amber-100 text-amber-800'
                  }`}>
                  {isAltOk ? '✓ Active' : altScore > 0 ? '● Partial' : '● Missing'}
                </span>
              </button>

              <button
                type="button"
                onClick={() => scrollToSection('geo', 'seo-sec-geo')}
                className={`w-full flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl text-xs font-bold transition-all text-left border cursor-pointer ${activeTab === 'geo'
                  ? 'bg-primary text-white border-primary shadow-md'
                  : 'text-slate-700 border-transparent hover:bg-slate-100'
                  }`}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <Zap className={`w-3.5 h-3.5 shrink-0 ${activeTab === 'geo' ? 'text-amber-300' : 'text-amber-500'}`} />
                  <span className="truncate">GEO (Generative AI)</span>
                </div>
                <span className={`text-[9px] font-black px-1.5 py-0.5 rounded-full shrink-0 ${activeTab === 'geo'
                  ? 'bg-white/20 text-white'
                  : isGeoOk
                    ? 'bg-emerald-100 text-emerald-800'
                    : 'bg-slate-100 text-slate-500'
                  }`}>
                  {isGeoOk ? '✓ 100%' : '● Tune'}
                </span>
              </button>

              <button
                type="button"
                onClick={() => scrollToSection('aeo', 'seo-sec-aeo')}
                className={`w-full flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl text-xs font-bold transition-all text-left border cursor-pointer ${activeTab === 'aeo'
                  ? 'bg-primary text-white border-primary shadow-md'
                  : 'text-slate-700 border-transparent hover:bg-slate-100'
                  }`}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <MessageSquare className={`w-3.5 h-3.5 shrink-0 ${activeTab === 'aeo' ? 'text-white' : 'text-indigo-600'}`} />
                  <span className="truncate">AEO (Voice &amp; Answer)</span>
                </div>
                <span className={`text-[9px] font-black px-1.5 py-0.5 rounded-full shrink-0 ${activeTab === 'aeo'
                  ? 'bg-white/20 text-white'
                  : isAeoOk
                    ? 'bg-emerald-100 text-emerald-800'
                    : 'bg-slate-100 text-slate-500'
                  }`}>
                  {isAeoOk ? '✓ 100%' : '● Tune'}
                </span>
              </button>

              <button
                type="button"
                onClick={() => scrollToSection('schema', 'seo-sec-schema')}
                className={`w-full flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl text-xs font-bold transition-all text-left border cursor-pointer ${activeTab === 'schema'
                  ? 'bg-primary text-white border-primary shadow-md'
                  : 'text-slate-700 border-transparent hover:bg-slate-100'
                  }`}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <FileCode className={`w-3.5 h-3.5 shrink-0 ${activeTab === 'schema' ? 'text-white' : 'text-primary'}`} />
                  <span className="truncate">JSON-LD Schema</span>
                </div>
                <span className={`text-[9px] font-black px-1.5 py-0.5 rounded-full shrink-0 ${activeTab === 'schema'
                  ? 'bg-white/20 text-white'
                  : isSchemaOk
                    ? 'bg-emerald-100 text-emerald-800'
                    : 'bg-red-100 text-red-700'
                  }`}>
                  {isSchemaOk ? '✓ Valid' : '● Fix'}
                </span>
              </button>

              <button
                type="button"
                onClick={() => scrollToSection('technical', 'seo-sec-technical')}
                className={`w-full flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl text-xs font-bold transition-all text-left border cursor-pointer ${activeTab === 'technical'
                  ? 'bg-primary text-white border-primary shadow-md'
                  : 'text-slate-700 border-transparent hover:bg-slate-100'
                  }`}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <Sliders className={`w-3.5 h-3.5 shrink-0 ${activeTab === 'technical' ? 'text-white' : 'text-purple-600'}`} />
                  <span className="truncate">Technical SEO</span>
                </div>
                <span className={`text-[9px] font-black px-1.5 py-0.5 rounded-full shrink-0 ${activeTab === 'technical'
                  ? 'bg-white/20 text-white'
                  : isTechnicalOk
                    ? 'bg-emerald-100 text-emerald-800'
                    : 'bg-slate-100 text-slate-500'
                  }`}>
                  {isTechnicalOk ? '✓ Ready' : '● Setup'}
                </span>
              </button>

              <button
                type="button"
                onClick={() => scrollToSection('score', 'seo-sec-score')}
                className={`w-full flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl text-xs font-bold transition-all text-left border cursor-pointer ${activeTab === 'score'
                  ? 'bg-primary text-white border-primary shadow-md'
                  : 'text-slate-700 border-transparent hover:bg-slate-100'
                  }`}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <BarChart3 className={`w-3.5 h-3.5 shrink-0 ${activeTab === 'score' ? 'text-white' : 'text-rose-500'}`} />
                  <span className="truncate">Validation &amp; Score</span>
                </div>
                <span className={`text-[9px] font-mono font-black px-1.5 py-0.5 rounded-full shrink-0 ${activeTab === 'score'
                  ? 'bg-white/20 text-white'
                  : overallScore >= 90
                    ? 'bg-emerald-100 text-emerald-800'
                    : overallScore >= 70
                      ? 'bg-amber-100 text-amber-800'
                      : 'bg-red-100 text-red-700'
                  }`}>
                  {overallScore}%
                </span>
              </button>
            </aside>

            {/* Right Scrollable Content Panel */}
            <main ref={mainRef} className="flex-1 p-6 space-y-6 overflow-y-auto bg-[#F8FAFC] scroll-smooth">
              {/* ── 1. Meta Data Management ── */}
              <section id="seo-sec-traditional" className="bg-white rounded-2xl p-4 border border-slate-200 shadow-xs space-y-4 scroll-mt-6">
                <div className="flex items-center justify-between gap-4 flex-wrap">
                  <div>
                    <h3 className="text-sm font-extrabold text-slate-900 m-0">Meta Data Management</h3>
                    <p className="text-xs text-slate-500 m-0 mt-0.5">
                      Optimize title, description, and target keywords for standard search engines (strictly within {SEO_TITLE_LIMIT} &amp; {SEO_DESCRIPTION_LIMIT} characters).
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
                        <Sparkles className="w-3.5 h-3.5 text-amber-300" />
                        <span>Generate Traditional SEO</span>
                      </>
                    )}
                  </button>
                </div>

                <div className="space-y-4">
                  {/* Meta Title */}
                  <div>
                    <div className="flex justify-between items-center text-xs mb-1.5 flex-wrap gap-2">
                      <div className="flex items-center gap-2">
                        <label className="font-extrabold text-slate-800">Meta Title</label>
                        <span className="text-[10px] text-slate-500 font-normal">(Search Result Headline)</span>
                      </div>
                      <div className="flex items-center gap-2 font-mono text-[11px]">
                        <span className={`px-2 py-0.5 rounded-md font-bold border text-[10px] ${
                          metaTitle.length >= 50 && metaTitle.length <= 60
                            ? 'text-emerald-700 bg-emerald-50 border-emerald-300'
                            : metaTitle.length >= 30 && metaTitle.length < 50
                              ? 'text-sky-700 bg-sky-50 border-sky-300'
                              : metaTitle.length > 60 && metaTitle.length <= 70
                                ? 'text-amber-700 bg-amber-50 border-amber-300'
                                : 'text-red-700 bg-red-50 border-red-300'
                        }`}>
                          {metaTitle.length >= 50 && metaTitle.length <= 60
                            ? '✓ Optimal (50-60)'
                            : metaTitle.length >= 30 && metaTitle.length < 50
                              ? 'ℹ Good Length'
                              : metaTitle.length > 60 && metaTitle.length <= 70
                                ? '⚠ Truncation Risk'
                                : metaTitle.length > 70
                                  ? '✗ Truncates in Google'
                                  : '✗ Too Short'}
                        </span>
                        <span className="font-bold text-slate-700">{metaTitle.length}/{SEO_TITLE_LIMIT} chars</span>
                      </div>
                    </div>
                    <input
                      type="text"
                      value={metaTitle}
                      onChange={(e) => setMetaTitle(e.target.value)}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-xs text-slate-800 font-semibold focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary bg-white shadow-2xs"
                      placeholder="Enter meta title (50-60 chars optimal for Google)..."
                    />
                    <div className="flex items-center justify-between text-[10px] text-slate-500 mt-1">
                      <span>Google Standard: <strong>50 – 60 characters</strong> (safe limit before truncation)</span>
                      <span className="font-mono">{SEO_TITLE_LIMIT - metaTitle.length >= 0 ? `${SEO_TITLE_LIMIT - metaTitle.length} chars left` : `${metaTitle.length - SEO_TITLE_LIMIT} chars over`}</span>
                    </div>
                  </div>

                  {/* Meta Description */}
                  <div>
                    <div className="flex justify-between items-center text-xs mb-1.5 flex-wrap gap-2">
                      <div className="flex items-center gap-2">
                        <label className="font-extrabold text-slate-800">Meta Description</label>
                        <span className="text-[10px] text-slate-500 font-normal">(Search Snippet Summary)</span>
                      </div>
                      <div className="flex items-center gap-2 font-mono text-[11px]">
                        <span className={`px-2 py-0.5 rounded-md font-bold border text-[10px] ${
                          metaDescription.length >= 120 && metaDescription.length <= 160
                            ? 'text-emerald-700 bg-emerald-50 border-emerald-300'
                            : metaDescription.length >= 70 && metaDescription.length < 120
                              ? 'text-sky-700 bg-sky-50 border-sky-300'
                              : metaDescription.length > 160 && metaDescription.length <= 175
                                ? 'text-amber-700 bg-amber-50 border-amber-300'
                                : 'text-red-700 bg-red-50 border-red-300'
                        }`}>
                          {metaDescription.length >= 120 && metaDescription.length <= 160
                            ? '✓ Optimal (120-160)'
                            : metaDescription.length >= 70 && metaDescription.length < 120
                              ? 'ℹ Good Length'
                              : metaDescription.length > 160 && metaDescription.length <= 175
                                ? '⚠ Truncation Risk'
                                : metaDescription.length > 175
                                  ? '✗ Truncates in Google'
                                  : '✗ Too Short'}
                        </span>
                        <span className="font-bold text-slate-700">{metaDescription.length}/{SEO_DESCRIPTION_LIMIT} chars</span>
                      </div>
                    </div>
                    <textarea
                      rows={3}
                      value={metaDescription}
                      onChange={(e) => setMetaDescription(e.target.value)}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-xs text-slate-800 font-medium focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary bg-white shadow-2xs"
                      placeholder="Enter meta description (120-160 chars optimal for Google)..."
                    />
                    <div className="flex items-center justify-between text-[10px] text-slate-500 mt-1">
                      <span>Google Standard: <strong>120 – 160 characters</strong> (snippet visibility threshold)</span>
                      <span className="font-mono">{SEO_DESCRIPTION_LIMIT - metaDescription.length >= 0 ? `${SEO_DESCRIPTION_LIMIT - metaDescription.length} chars left` : `${metaDescription.length - SEO_DESCRIPTION_LIMIT} chars over`}</span>
                    </div>
                  </div>

                  {/* ── Meta Keywords (Bubble Tags with Real-time Add & Cross) ── */}
                  <div className="pt-2 border-t border-slate-100">
                    <div className="flex justify-between items-center text-xs mb-1.5 flex-wrap gap-2">
                      <div className="flex items-center gap-2">
                        <label className="font-extrabold text-slate-800 flex items-center gap-1.5">
                          <Tag className="w-3.5 h-3.5 text-primary" />
                          <span>Meta Keywords</span>
                        </label>
                        <span className="text-[10px] text-slate-500 font-normal">(Target Search Queries &amp; Indexation Tags)</span>
                      </div>
                      <div className="flex items-center gap-2 font-mono text-[11px]">
                        <button
                          type="button"
                          onClick={handleExtractKeywords}
                          disabled={generatingSection === 'keywords'}
                          className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-primary text-white text-[11px] font-extrabold shadow-xs hover:brightness-110 transition-all cursor-pointer disabled:opacity-75 font-sans"
                          title="Analyze frontend page content and extract relevant SEO keywords"
                        >
                          {generatingSection === 'keywords' ? (
                            <>
                              <Loader2 className="w-3 h-3 animate-spin" />
                              <span>Analyzing...</span>
                            </>
                          ) : (
                            <>
                              <Sparkles className="w-3 h-3 text-amber-300" />
                              <span>Analyze &amp; Extract Keywords</span>
                            </>
                          )}
                        </button>
                        <span className={`px-2 py-0.5 rounded-md font-bold border text-[10px] ${
                          metaKeywords.length >= 3 && metaKeywords.length <= 12
                            ? 'text-emerald-700 bg-emerald-50 border-emerald-300'
                            : metaKeywords.length > 12
                              ? 'text-amber-700 bg-amber-50 border-amber-300'
                              : metaKeywords.length > 0
                                ? 'text-sky-700 bg-sky-50 border-sky-300'
                                : 'text-slate-500 bg-slate-50 border-slate-200'
                        }`}>
                          {metaKeywords.length >= 3 && metaKeywords.length <= 12
                            ? `✓ Optimal (${metaKeywords.length} tags)`
                            : metaKeywords.length > 12
                              ? `⚠ High Tag Count (${metaKeywords.length})`
                              : metaKeywords.length > 0
                                ? `ℹ ${metaKeywords.length} tag${metaKeywords.length === 1 ? '' : 's'} (3-8 recommended)`
                                : '0 keywords'}
                        </span>
                        {metaKeywords.length > 0 && (
                          <button
                            type="button"
                            onClick={handleClearAllKeywords}
                            className="text-[10px] font-bold text-white bg-red-600 hover:bg-red-700 hover:underline cursor-pointer rounded-full p-1"
                          >
                            <X className="w-4 h-4 stroke-[2]"/>
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Input row */}
                    <div className="flex items-center gap-2">
                      <div className="relative flex-1">
                        <input
                          type="text"
                          value={keywordInput}
                          onChange={(e) => setKeywordInput(e.target.value)}
                          onKeyDown={handleKeywordKeyDown}
                          placeholder="Type keyword and press Enter or comma (e.g., Umrah Packages UK, Hajj 2027)..."
                          className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-xs text-slate-800 font-medium focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary bg-white shadow-2xs pr-10"
                        />
                        {keywordInput.trim() && (
                          <button
                            type="button"
                            onClick={() => setKeywordInput('')}
                            className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer p-0.5"
                            title="Clear input"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => handleAddKeyword()}
                        disabled={!keywordInput.trim()}
                        className="inline-flex items-center gap-1 px-4 py-2.5 rounded-xl bg-primary text-white text-xs font-bold hover:brightness-110 disabled:opacity-50 disabled:cursor-not-allowed transition-all cursor-pointer shadow-2xs shrink-0"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>Add</span>
                      </button>
                    </div>

                    {/* Bubble Tags Container with Crossing */}
                    <div className="mt-2.5 p-3 rounded-xl border border-slate-200/80 bg-slate-50/70 min-h-[46px] flex flex-wrap items-center gap-2">
                      {metaKeywords.length === 0 ? (
                        <span className="text-[11px] text-slate-500 italic">
                          No keywords added yet. Type above and press Enter, or click suggested keywords below to add.
                        </span>
                      ) : (
                        metaKeywords.map((kw, idx) => (
                          <span
                            key={`${kw}-${idx}`}
                            className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-white text-blue-800 border border-blue-500 shadow-2xs hover:border-blue-600 transition-all animate-in fade-in zoom-in-95 duration-150 group"
                          >
                            <span className="text-blue-800 font-bold text-[10px]">#</span>
                            <span>{kw}</span>
                            <button
                              type="button"
                              onClick={() => handleRemoveKeyword(idx)}
                              className="w-5 h-5 rounded-full flex items-center justify-center text-white bg-red-600 hover:bg-red-700 transition-colors cursor-pointer p-1 -mr-0.5 ml-0.5"
                              title={`Remove keyword: ${kw}`}
                              aria-label={`Remove keyword: ${kw}`}
                            >
                              <X className="w-3 h-3 stroke-[2.5]" />
                            </button>
                          </span>
                        ))
                      )}
                    </div>

                    {/* Suggested Keywords Chips */}
                    {getSuggestedKeywords().length > 0 && (
                      <div className="mt-2 flex items-center gap-1.5 flex-wrap text-[11px]">
                        <span className="text-slate-400 font-semibold text-[10px] uppercase tracking-wider mr-0.5">Quick Add:</span>
                        {getSuggestedKeywords().slice(0, 6).map((sug) => (
                          <button
                            key={sug}
                            type="button"
                            onClick={() => handleAddKeyword(sug)}
                            className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-white hover:bg-emerald-50 text-slate-600 hover:text-emerald-800 border border-slate-200 hover:border-emerald-300 text-[11px] font-medium transition-all cursor-pointer shadow-2xs"
                          >
                            <Plus className="w-2.5 h-2.5 text-primary" />
                            <span>{sug}</span>
                          </button>
                        ))}
                      </div>
                    )}

                    <div className="flex items-center justify-between text-[10px] text-slate-500 mt-1">
                      <span>Press <strong className="text-primary">Space</strong> to insert a comma, then press <strong className="text-primary">Enter</strong> or click <strong className="text-primary">+ Add</strong> to add separate tags. Click <strong className="text-red-600 text-md">×</strong> to remove.</span>
                      <span className="font-semibold">{metaKeywords.length} tags defined</span>
                    </div>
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
                    <p className="text-xs text-slate-500 m-0 mt-0.5">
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
                          <Sparkles className="w-3.5 h-3.5 text-amber-300" />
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
                  {entityImages.length > 0 ? (
                    entityImages.map((img, idx) => (
                      <div key={img.key || idx} className="flex items-center gap-4 p-3.5 rounded-2xl border border-slate-200 bg-slate-50/50">
                        <div className="w-20 h-16 rounded-xl bg-slate-200 overflow-hidden shrink-0 flex items-center justify-center border border-slate-300 relative">
                          <img
                            src={img.url}
                            alt={img.alt || img.label}
                            className="w-full h-full object-cover"
                            onError={(e) => {
                              (e.target as HTMLElement).style.display = 'none';
                            }}
                          />
                          <div className="absolute inset-0 flex items-center justify-center -z-10 text-slate-400">
                            <ImageIcon className="w-6 h-6" />
                          </div>
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center justify-between mb-1.5 flex-wrap gap-2">
                            <div className="flex items-center gap-2">
                              <span className="text-xs font-bold text-slate-800 truncate">{img.label}</span>
                              <span className="text-[9px] font-mono uppercase bg-slate-200 text-slate-600 px-1.5 py-0.5 rounded">
                                {img.key}
                              </span>
                            </div>
                            <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${safeStr(img.alt).length > 5
                              ? 'text-emerald-700 bg-emerald-100 border-emerald-300'
                              : 'text-amber-700 bg-amber-100 border-amber-300'
                            }`}>
                              {safeStr(img.alt).length > 5 ? '✓ Alt Defined' : '⚠ Missing Alt'}
                            </span>
                          </div>
                          <input
                            type="text"
                            value={img.alt || ''}
                            onChange={(e) => {
                              const val = e.target.value;
                              setEntityImages(prev => prev.map((item, i) => i === idx ? { ...item, alt: val } : item));
                              if (img.key === 'hero') setHeroAlt(val);
                            }}
                            className="w-full px-3 py-1.5 rounded-lg border border-slate-300 text-xs text-slate-800 bg-white font-medium focus:border-primary focus:outline-none"
                            placeholder={`Descriptive alt text for ${img.label}...`}
                          />
                        </div>
                      </div>
                    ))
                  ) : (
                    <>
                      {/* Hero Image Alt */}
                      <div className="flex items-center gap-4 p-3.5 rounded-2xl border border-slate-200 bg-slate-50/50">
                        <div className="w-20 h-16 rounded-xl bg-slate-200 overflow-hidden shrink-0 flex items-center justify-center border border-slate-300 relative">
                          <img
                            src={
                              ogImageUrl ||
                              pageData.bannerBgImage ||
                              pageData.seoData?.bannerBgImage ||
                              pageData.seoData?.ogImageUrl ||
                              pageData.raw?.imageUrl ||
                              pageData.raw?.featuredImage ||
                              pageData.raw?.bannerBgImage ||
                              '/img/logo.png'
                            }
                            alt={heroAlt || 'Hero visual preview'}
                            className="w-full h-full object-cover"
                            onError={(e) => {
                              (e.target as HTMLElement).style.display = 'none';
                            }}
                          />
                          <div className="absolute inset-0 flex items-center justify-center -z-10 text-slate-400">
                            <ImageIcon className="w-6 h-6" />
                          </div>
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center justify-between mb-1.5 flex-wrap gap-2">
                            <span className="text-xs font-bold text-slate-800">Featured Hero Image</span>
                            <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${heroAltStr.length > 5
                              ? 'text-emerald-700 bg-emerald-100 border-emerald-300'
                              : 'text-amber-700 bg-amber-100 border-amber-300'
                              }`}>
                              {heroAltStr.length > 5 ? '✓ Alt Defined' : '⚠ Missing Alt'}
                            </span>
                          </div>
                          <input
                            type="text"
                            value={heroAlt}
                            onChange={(e) => setHeroAlt(e.target.value)}
                            className="w-full px-3 py-1.5 rounded-lg border border-slate-300 text-xs text-slate-800 bg-white font-medium focus:border-primary focus:outline-none"
                            placeholder="Descriptive alt text for screen readers & search engines..."
                          />
                        </div>
                      </div>

                      {/* Open Graph Social Card Alt */}
                      <div className="flex items-center gap-4 p-3.5 rounded-2xl border border-slate-200 bg-slate-50/50">
                        <div className="w-20 h-16 rounded-xl bg-slate-200 overflow-hidden shrink-0 flex items-center justify-center border border-slate-300 relative">
                          <img
                            src={
                              ogImageUrl ||
                              pageData.seoData?.ogImageUrl ||
                              pageData.bannerBgImage ||
                              pageData.raw?.imageUrl ||
                              '/img/logo.png'
                            }
                            alt={ogCardAlt || 'OpenGraph preview'}
                            className="w-full h-full object-cover"
                            onError={(e) => {
                              (e.target as HTMLElement).style.display = 'none';
                            }}
                          />
                          <div className="absolute inset-0 flex items-center justify-center -z-10 text-slate-400">
                            <Globe className="w-6 h-6 text-primary" />
                          </div>
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center justify-between mb-1.5 flex-wrap gap-2">
                            <span className="text-xs font-bold text-slate-800">Open Graph Social Share Card (1200x630)</span>
                            <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${ogAltStr.length > 5
                              ? 'text-emerald-700 bg-emerald-100 border-emerald-300'
                              : 'text-amber-700 bg-amber-100 border-amber-300'
                              }`}>
                              {ogAltStr.length > 5 ? '✓ Alt Defined' : '⚠ Missing Alt'}
                            </span>
                          </div>
                          <input
                            type="text"
                            value={ogCardAlt}
                            onChange={(e) => setOgCardAlt(e.target.value)}
                            className="w-full px-3 py-1.5 rounded-lg border border-slate-300 text-xs text-slate-800 bg-white font-medium focus:border-primary focus:outline-none"
                            placeholder="Social card image description..."
                          />
                        </div>
                      </div>
                    </>
                  )}
                </div>
              </section>

              {/* ── 3. GEO (Generative Engine Optimization) ── */}
              <section id="seo-sec-geo" className="bg-white rounded-2xl p-4 border border-slate-200 shadow-xs space-y-4 scroll-mt-6">
                <div className="flex items-center justify-between gap-4 flex-wrap">
                  <div>
                    <h3 className="text-sm font-extrabold text-slate-900 m-0">GEO (Generative Engine Optimization)</h3>
                    <p className="text-xs text-slate-500 m-0 mt-0.5">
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
                        <Sparkles className="w-3.5 h-3.5 text-amber-300" />
                        <span>Generate GEO</span>
                      </>
                    )}
                  </button>
                </div>

                <div className="space-y-3">
                  <div>
                    <label className="block text-xs font-extrabold text-slate-800 mb-1">AI Page Summary &amp; Facts</label>
                    <textarea
                      rows={3}
                      value={geoSummary}
                      onChange={(e) => setGeoSummary(e.target.value)}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-xs text-slate-800 bg-slate-50/50"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-extrabold text-slate-800 mb-1">Entity &amp; Topic Clusters</label>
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
                    <p className="text-xs text-slate-500 m-0 mt-0.5">
                      Optimize for Featured Snippets, Voice Search, and &quot;People Also Ask&quot; blocks.
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setShowRawFaqs(!showRawFaqs)}
                      className="inline-flex items-center gap-1 text-[11px] font-bold text-slate-700 bg-slate-100 border border-slate-300 px-3 py-1.5 rounded-full hover:bg-slate-200 transition-colors cursor-pointer"
                    >
                      {showRawFaqs ? 'Show Form View' : 'Raw Text View'}
                    </button>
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
                          <Sparkles className="w-3.5 h-3.5 text-amber-300" />
                          <span>Generate AEO FAQs</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>

                {showRawFaqs ? (
                  <div>
                    <label className="block text-xs font-extrabold text-slate-800 mb-1">Raw FAQ Markdown / Plain Text</label>
                    <textarea
                      rows={6}
                      value={aeoFaqs}
                      onChange={(e) => {
                        setAeoFaqs(e.target.value);
                        setFaqs(parseFaqsFromString(e.target.value));
                      }}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-xs text-slate-800 font-mono bg-slate-50/50"
                    />
                  </div>
                ) : (
                  <div className="space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-slate-700">
                        Configured FAQs ({faqs.length})
                      </span>
                      <button
                        type="button"
                        onClick={handleAddFaq}
                        className="inline-flex items-center gap-1 text-[11px] font-bold text-primary bg-emerald-50 border border-emerald-200 px-2.5 py-1 rounded-lg hover:bg-emerald-100 transition-colors cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>Add Question</span>
                      </button>
                    </div>

                    {faqs.length === 0 ? (
                      <div className="p-4 rounded-xl border border-dashed border-slate-300 text-center bg-slate-50">
                        <p className="text-xs text-slate-500 mb-2">No structured FAQs configured for this entity.</p>
                        <button
                          type="button"
                          onClick={handleAddFaq}
                          className="inline-flex items-center gap-1 text-xs font-bold text-primary hover:underline cursor-pointer"
                        >
                          <Plus className="w-3.5 h-3.5" /> Add first question
                        </button>
                      </div>
                    ) : (
                      faqs.map((faq, idx) => (
                        <div key={idx} className="p-3 rounded-xl border border-slate-200 bg-slate-50/60 space-y-2">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[11px] font-black uppercase text-primary tracking-wide">
                              Question #{idx + 1}
                            </span>
                            <button
                              type="button"
                              onClick={() => handleRemoveFaq(idx)}
                              className="p-1 text-slate-400 hover:text-red-600 rounded-md transition-colors cursor-pointer"
                              title="Remove FAQ"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                          <input
                            type="text"
                            value={faq.question}
                            onChange={(e) => handleFaqChange(idx, 'question', e.target.value)}
                            placeholder="e.g. What is included in this package?"
                            className="w-full px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-bold text-slate-800 bg-white focus:border-primary focus:outline-none"
                          />
                          <textarea
                            rows={2}
                            value={faq.answer}
                            onChange={(e) => handleFaqChange(idx, 'answer', e.target.value)}
                            placeholder="Clear, factual, and direct answer for search snippets..."
                            className="w-full px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-medium text-slate-800 bg-white focus:border-primary focus:outline-none"
                          />
                        </div>
                      ))
                    )}
                  </div>
                )}
              </section>

              {/* ── 5. Dynamic JSON-LD Schema ── */}
              <section id="seo-sec-schema" className="bg-white rounded-2xl p-4 border border-slate-200 shadow-xs space-y-4 scroll-mt-6">
                <div className="flex items-center justify-between gap-4 flex-wrap">
                  <div>
                    <h3 className="text-sm font-extrabold text-slate-900 m-0">Dynamic JSON-LD Schema</h3>
                    <p className="text-xs text-slate-500 m-0 mt-0.5">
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
                        <Sparkles className="w-3.5 h-3.5 text-amber-300" />
                        <span>Generate JSON-LD Schema</span>
                      </>
                    )}
                  </button>
                </div>

                <div className="space-y-3">
                  <div>
                    <label className="block text-xs font-extrabold text-slate-800 mb-1">Primary Schema Type</label>
                    <select
                      value={schemaType}
                      onChange={(e) => setSchemaType(e.target.value)}
                      className="w-full max-w-xs px-3.5 py-2 rounded-xl border border-slate-300 text-xs text-slate-800 font-bold bg-white"
                    >
                      <option value="TouristTrip">TouristTrip (Pilgrimage / Umrah / Hajj Package)</option>
                      <option value="WebPage">WebPage</option>
                      <option value="TravelAgency">TravelAgency</option>
                      <option value="Product">Product / Package</option>
                      <option value="Trip">Trip / Travel Package</option>
                      <option value="Article">Article</option>
                      <option value="GovernmentService">GovernmentService (Saudi Visa)</option>
                      <option value="Organization">Organization</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-extrabold text-slate-800 mb-1">JSON-LD</label>
                    <div className="relative bg-white rounded-2xl p-4 overflow-hidden border border-slate-700">
                      <textarea
                        rows={8}
                        value={jsonLdPayload}
                        onChange={(e) => setJsonLdPayload(e.target.value)}
                        className="w-full bg-transparent text-white font-mono text-xs focus:outline-none resize-y"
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
                    <p className="text-xs text-slate-500 m-0 mt-0.5">Canonical URLs, Indexing rules, and Open Graph attributes.</p>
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
                        <Sparkles className="w-3.5 h-3.5 text-amber-300" />
                        <span>Generate Technical SEO</span>
                      </>
                    )}
                  </button>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-extrabold text-slate-800 mb-1">Canonical URL</label>
                    <input
                      type="text"
                      value={canonicalUrl}
                      onChange={(e) => setCanonicalUrl(e.target.value)}
                      placeholder={buildEntityUrl(pageData.entityType, pageData.raw || pageData, seoOrigin)}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 bg-white text-xs text-slate-800 focus:ring-2 focus:ring-primary/20 focus:border-primary outline-none"
                    />
                    <p className="text-[11px] text-slate-500 mt-1">Leave auto-filled or enter a custom canonical URL (HTTPS or /path).</p>
                  </div>

                  <div>
                    <label className="block text-xs font-extrabold text-slate-800 mb-1">Open Graph Social Card Image URL</label>
                    <input
                      type="text"
                      value={ogImageUrl}
                      onChange={(e) => setOgImageUrl(e.target.value)}
                      placeholder="/images_BHT/... or https://..."
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 bg-white text-xs text-slate-800 focus:ring-2 focus:ring-primary/20 focus:border-primary outline-none"
                    />
                    <p className="text-[11px] text-slate-500 mt-1">Recommended 1200×630 image used when sharing on WhatsApp, X, or Facebook.</p>
                  </div>

                  <div className="md:col-span-2">
                    <label className="block text-xs font-extrabold text-slate-800 mb-1">Robots Meta</label>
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
                  <p className="text-xs text-slate-500 m-0 mt-0.5">Real-time automated diagnostic audit and issue checklist for this page.</p>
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
                      <span className="text-[9px] font-extrabold text-slate-500 uppercase tracking-wider">OVERALL SCORE</span>
                    </div>
                  </div>

                  {/* Score Breakdown Progress Bars */}
                  <div className="flex-1 w-full space-y-2.5">
                    {/* Traditional SEO */}
                    <div>
                      <div className="flex justify-between text-xs font-bold text-slate-700 mb-1">
                        <span>Traditional SEO (Title &amp; Meta)</span>
                        <span className={traditionalScore >= 80 ? 'text-emerald-600' : traditionalScore >= 50 ? 'text-amber-600' : 'text-red-600'}>
                          {traditionalScore}%
                        </span>
                      </div>
                      <div className="w-full bg-slate-200 rounded-full h-2 overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-all duration-500 ${traditionalScore >= 80 ? 'bg-emerald-500' : traditionalScore >= 50 ? 'bg-amber-500' : 'bg-red-500'}`}
                          style={{ width: `${traditionalScore}%` }}
                        />
                      </div>
                    </div>

                    {/* Image Alt Texts */}
                    <div>
                      <div className="flex justify-between text-xs font-bold text-slate-700 mb-1">
                        <span>Image Alt Texts (Hero &amp; Social Card)</span>
                        <span className={altScore === 100 ? 'text-emerald-600' : altScore >= 50 ? 'text-amber-600' : 'text-red-600'}>
                          {altScore}%
                        </span>
                      </div>
                      <div className="w-full bg-slate-200 rounded-full h-2 overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-all duration-500 ${altScore === 100 ? 'bg-emerald-500' : altScore >= 50 ? 'bg-amber-500' : 'bg-red-500'}`}
                          style={{ width: `${altScore}%` }}
                        />
                      </div>
                    </div>

                    {/* Generative & Answer SEO (AEO / GEO) */}
                    <div>
                      <div className="flex justify-between text-xs font-bold text-slate-700 mb-1">
                        <span>Generative &amp; Answer SEO (AEO / GEO)</span>
                        <span className={aeoGeoScore >= 80 ? 'text-emerald-600' : aeoGeoScore >= 50 ? 'text-amber-600' : 'text-slate-500'}>
                          {aeoGeoScore}%
                        </span>
                      </div>
                      <div className="w-full bg-slate-200 rounded-full h-2 overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-all duration-500 ${aeoGeoScore >= 80 ? 'bg-emerald-500' : aeoGeoScore >= 50 ? 'bg-amber-500' : 'bg-slate-400'}`}
                          style={{ width: `${aeoGeoScore}%` }}
                        />
                      </div>
                    </div>

                    {/* Structured JSON-LD Schema */}
                    <div>
                      <div className="flex justify-between text-xs font-bold text-slate-700 mb-1">
                        <span>Structured JSON-LD Schema</span>
                        <span className={schemaScore === 100 ? 'text-emerald-600' : schemaScore >= 40 ? 'text-amber-600' : 'text-red-600'}>
                          {schemaScore}%
                        </span>
                      </div>
                      <div className="w-full bg-slate-200 rounded-full h-2 overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-all duration-500 ${schemaScore === 100 ? 'bg-emerald-500' : schemaScore >= 40 ? 'bg-amber-500' : 'bg-red-500'}`}
                          style={{ width: `${schemaScore}%` }}
                        />
                      </div>
                    </div>

                    {/* Technical & Directives */}
                    <div>
                      <div className="flex justify-between text-xs font-bold text-slate-700 mb-1">
                        <span>Technical &amp; Index Directives</span>
                        <span className={technicalScore === 100 ? 'text-emerald-600' : 'text-amber-600'}>
                          {technicalScore}%
                        </span>
                      </div>
                      <div className="w-full bg-slate-200 rounded-full h-2 overflow-hidden">
                        <div
                          className="bg-emerald-500 h-full rounded-full transition-all duration-500"
                          style={{ width: `${technicalScore}%` }}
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
                        className={`px-2.5 py-1 rounded-md text-[11px] font-bold flex items-center gap-1 transition-all cursor-pointer ${previewDevice === 'desktop' ? 'bg-white text-primary shadow-xs' : 'text-slate-500'}`}
                      >
                        <Monitor className="w-3 h-3" /> Desktop
                      </button>
                      <button
                        type="button"
                        onClick={() => setPreviewDevice('mobile')}
                        className={`px-2.5 py-1 rounded-md text-[11px] font-bold flex items-center gap-1 transition-all cursor-pointer ${previewDevice === 'mobile' ? 'bg-white text-primary shadow-xs' : 'text-slate-500'}`}
                      >
                        <Smartphone className="w-3 h-3" /> Mobile
                      </button>
                    </div>
                  </div>

                  {/* Google Search Result Card */}
                  <div className={`p-4 rounded-2xl bg-white border border-slate-200 shadow-sm space-y-1 ${previewDevice === 'mobile' ? 'max-w-sm' : ''}`}>
                    <div className="text-[11px] text-emerald-700 truncate font-mono">
                      {canonicalUrl || buildEntityUrl(pageData.entityType, pageData.raw || pageData, seoOrigin)}
                    </div>
                    <div className="text-base font-bold text-blue-800 hover:underline cursor-pointer truncate">
                      {metaTitle || 'British Hajj Travel UK'}
                    </div>
                    <div className="text-xs text-slate-600 line-clamp-2 leading-relaxed">
                      {metaDescription || 'Official travel packages and services.'}
                    </div>
                    {metaKeywords.length > 0 && (
                      <div className="flex flex-wrap gap-1 pt-1.5 border-t border-slate-100">
                        {metaKeywords.map((kw, i) => (
                          <span key={i} className="inline-block text-[10px] font-medium text-slate-500 bg-slate-100 rounded px-1.5 py-0.5">
                            #{kw}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                </div>

                {/* ── Audit Checklist & Action Items ── */}
                <div className="space-y-3 pt-2 border-t border-slate-100">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className={`text-xs font-extrabold px-2.5 py-0.5 rounded-full border ${criticalIssues.length > 0 ? 'text-red-700 bg-red-50 border-red-200' : 'text-slate-400 bg-slate-50 border-slate-200'}`}>
                        🔴 {criticalIssues.length} Critical Fixes
                      </span>
                      <span className={`text-xs font-extrabold px-2.5 py-0.5 rounded-full border ${warningIssues.length > 0 ? 'text-amber-700 bg-amber-50 border-amber-200' : 'text-slate-400 bg-slate-50 border-slate-200'}`}>
                        🟡 {warningIssues.length} Warnings
                      </span>
                      <span className="text-xs font-extrabold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 rounded-full">
                        🟢 {passedChecks.length} Passed
                      </span>
                    </div>
                    {criticalIssues.length > 0 && (
                      <button
                        type="button"
                        onClick={handleGenerateAll}
                        disabled={isGeneratingAll}
                        className="text-xs font-bold text-primary hover:text-emerald-700 underline flex items-center gap-1 cursor-pointer"
                      >
                        <Sparkles className="w-3 h-3 text-amber-500" /> Auto-resolve all with AI
                      </button>
                    )}
                  </div>

                  <div className="space-y-2 pt-2">
                    {/* Critical Issues */}
                    {criticalIssues.map((issue, idx) => (
                      <div
                        key={`crit-${idx}`}
                        className="flex items-center justify-between p-2.5 rounded-xl bg-red-50/70 border border-red-200 text-xs animate-in fade-in duration-200"
                      >
                        <span className="flex items-center gap-2 font-bold text-red-900">
                          <AlertCircle className="w-4 h-4 text-red-600 shrink-0" /> {issue.text}
                        </span>
                        <button
                          type="button"
                          onClick={() => scrollToSection(issue.tab, `seo-sec-${issue.tab}`)}
                          className="text-[10px] font-bold text-red-700 bg-white hover:bg-red-100 border border-red-300 px-2.5 py-1 rounded-lg cursor-pointer shrink-0 transition-colors"
                        >
                          Fix in {issue.category} →
                        </button>
                      </div>
                    ))}

                    {/* Warning Issues */}
                    {warningIssues.map((issue, idx) => (
                      <div
                        key={`warn-${idx}`}
                        className="flex items-center justify-between p-2.5 rounded-xl bg-amber-50/70 border border-amber-200 text-xs animate-in fade-in duration-200"
                      >
                        <span className="flex items-center gap-2 font-bold text-amber-900">
                          <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" /> {issue.text}
                        </span>
                        <button
                          type="button"
                          onClick={() => scrollToSection(issue.tab, `seo-sec-${issue.tab}`)}
                          className="text-[10px] font-bold text-amber-700 bg-white hover:bg-amber-100 border border-amber-300 px-2.5 py-1 rounded-lg cursor-pointer shrink-0 transition-colors"
                        >
                          Optimize {issue.category} →
                        </button>
                      </div>
                    ))}

                    {/* Passed Items */}
                    {passedChecks.map((item, idx) => (
                      <div
                        key={`pass-${idx}`}
                        className="flex items-center justify-between p-2.5 rounded-xl bg-emerald-50/60 border border-emerald-100 text-xs animate-in fade-in duration-200"
                      >
                        <span className="flex items-center gap-2 font-bold text-slate-800">
                          <CheckCircle2 className="w-4 h-4 text-primary shrink-0" /> {item.text}
                        </span>
                        <span className="text-[10px] font-bold text-slate-500 bg-white border border-slate-200 px-2 py-0.5 rounded-md shrink-0">
                          {item.category}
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
