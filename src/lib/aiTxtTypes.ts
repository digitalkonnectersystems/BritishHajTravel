/**
 * Shared TypeScript types, constants, and specification metadata
 * for the AI.txt Configuration & Management module (and LLMs.txt config).
 */

export type AiTxtSpecificationId = 'spawning-ai-txt' | 'ietf-ai-txt-draft';
export type AiTxtPolicyMode = 'spawning' | 'custom';
export type AiTxtPermission = 'allow' | 'disallow';
export type AiTxtTriPolicy = 'allow' | 'disallow' | 'unspecified';
export type AiTxtRuleType = 'allow' | 'disallow' | 'crawler' | 'content_type' | 'custom';
export type AiTxtValidationStatus = 'not_validated' | 'pass' | 'warning' | 'failed';
export type AiTxtCheckStatus = 'PASS' | 'WARNING' | 'FAILED' | 'NOT_APPLICABLE';

export const AI_TXT_DEFAULT_SITE_ID = 'default';
export const AI_TXT_SPECIFICATION_ID: AiTxtSpecificationId = 'spawning-ai-txt';
export const AI_TXT_SPECIFICATION_VERSION = '1.0';
export const AI_TXT_CONTENT_TYPE_HEADER = 'text/plain; charset=utf-8';
export const AI_TXT_PUBLIC_CACHE_CONTROL = 'public, no-cache, must-revalidate';
export const AI_TXT_ADMIN_ROLES = ['super_admin', 'admin', 'seo_manager'] as const;

export interface AiTxtSpecDefinition {
  id: AiTxtSpecificationId;
  label: string;
  version: string;
  status: string;
  summary: string;
  supportedDirectives: string[];
  unsupportedNotice: string;
  referenceUrl: string;
}

export const AI_TXT_SPECIFICATIONS: Record<AiTxtSpecificationId, AiTxtSpecDefinition> = {
  'spawning-ai-txt': {
    id: 'spawning-ai-txt',
    label: 'Spawning AI.txt (Community Draft)',
    version: '1.0',
    status: 'Informal community convention — not an official W3C or IETF RFC',
    summary:
      'Uses robots-style User-Agent, Allow, and Disallow directives paired with descriptive metadata comments to express AI training consent.',
    supportedDirectives: ['User-Agent', 'Allow', 'Disallow', '# Comments'],
    unsupportedNotice:
      'Fields such as attribution, licensing URLs, commercial usage, contact emails, and granular purpose rules are informational only and are NOT enforced by AI crawlers.',
    referenceUrl: 'https://spawning.ai/',
  },
  'ietf-ai-txt-draft': {
    id: 'ietf-ai-txt-draft',
    label: 'IETF-Style AI.txt Draft (Key-Value)',
    version: '1.0',
    status: 'Experimental draft convention — no guaranteed crawler compliance',
    summary:
      'Outputs structured key-value declarations (Spec-Version, Site-Name, Site-URL, Training, and media toggles) alongside optional User-Agent path rules.',
    supportedDirectives: [
      'Spec-Version',
      'Site-Name',
      'Site-URL',
      'Training',
      'Text',
      'Images',
      'Audio',
      'Video',
      'Code',
      'User-Agent',
      'Allow',
      'Disallow',
    ],
    unsupportedNotice:
      'Key-value policy declarations are advisory metadata only. Most crawlers currently honor robots.txt (RFC 9309) rather than ai.txt.',
    referenceUrl: 'https://spawning.ai/',
  },
};

export interface AiCrawlerDefinition {
  userAgent: string;
  operator: string;
  officialRole: string;
  category: 'training' | 'search_discovery' | 'user_fetch' | 'control_token';
  honorsRobotsTxt: 'yes' | 'partial' | 'no';
  honorsAiTxt: 'no' | 'experimental';
  notes: string;
  defaultRecommended: AiTxtPermission;
}

export const RECOGNIZED_AI_CRAWLERS: AiCrawlerDefinition[] = [
  {
    userAgent: 'GPTBot',
    operator: 'OpenAI',
    officialRole: 'Model training crawler (gptbot.json)',
    category: 'training',
    honorsRobotsTxt: 'yes',
    honorsAiTxt: 'no',
    notes: 'Used to crawl content for training OpenAI generative models.',
    defaultRecommended: 'disallow',
  },
  {
    userAgent: 'OAI-SearchBot',
    operator: 'OpenAI',
    officialRole: 'Search discovery & citations (searchbot.json)',
    category: 'search_discovery',
    honorsRobotsTxt: 'yes',
    honorsAiTxt: 'no',
    notes: 'Links to and surfaces websites in ChatGPT search results.',
    defaultRecommended: 'allow',
  },
  {
    userAgent: 'ChatGPT-User',
    operator: 'OpenAI',
    officialRole: 'User-initiated live fetch',
    category: 'user_fetch',
    honorsRobotsTxt: 'partial',
    honorsAiTxt: 'no',
    notes: 'Triggered directly by end users; robots.txt may not always apply.',
    defaultRecommended: 'allow',
  },
  {
    userAgent: 'Google-Extended',
    operator: 'Google',
    officialRole: 'Gemini training & grounding control token',
    category: 'control_token',
    honorsRobotsTxt: 'yes',
    honorsAiTxt: 'no',
    notes: 'Controls Gemini training/grounding only; does not affect Google Search ranking.',
    defaultRecommended: 'disallow',
  },
  {
    userAgent: 'ClaudeBot',
    operator: 'Anthropic',
    officialRole: 'Model training crawler',
    category: 'training',
    honorsRobotsTxt: 'yes',
    honorsAiTxt: 'no',
    notes: 'Distinct from Claude-SearchBot and Claude-User.',
    defaultRecommended: 'disallow',
  },
  {
    userAgent: 'PerplexityBot',
    operator: 'Perplexity AI',
    officialRole: 'Search discovery & indexing',
    category: 'search_discovery',
    honorsRobotsTxt: 'yes',
    honorsAiTxt: 'no',
    notes: 'Surfaces and cites web pages in Perplexity search answers.',
    defaultRecommended: 'allow',
  },
  {
    userAgent: 'CCBot',
    operator: 'Common Crawl',
    officialRole: 'Open dataset crawling',
    category: 'training',
    honorsRobotsTxt: 'yes',
    honorsAiTxt: 'no',
    notes: 'Builds public web archives widely used in LLM training datasets.',
    defaultRecommended: 'disallow',
  },
  {
    userAgent: 'Applebot-Extended',
    operator: 'Apple',
    officialRole: 'Passive training control token',
    category: 'control_token',
    honorsRobotsTxt: 'yes',
    honorsAiTxt: 'no',
    notes: 'Control token honored by Applebot for Apple Intelligence training.',
    defaultRecommended: 'disallow',
  },
];

export interface AiTxtPolicySettings {
  aiTraining: AiTxtTriPolicy;
  aiIndexing: AiTxtTriPolicy;
  aiSummarization: AiTxtTriPolicy;
  aiSearch: AiTxtTriPolicy;
  ragUsage: AiTxtTriPolicy;
  commercialUsage: AiTxtTriPolicy;
  attributionRequired: boolean;
  /** Per-crawler explicit overrides keyed by userAgent (e.g. GPTBot -> 'disallow') */
  crawlerPolicies: Record<string, AiTxtTriPolicy>;
  /** Media-level directives used by IETF-style key-value mode */
  mediaPolicies: {
    text: AiTxtTriPolicy;
    images: AiTxtTriPolicy;
    audio: AiTxtTriPolicy;
    video: AiTxtTriPolicy;
    code: AiTxtTriPolicy;
  };
  /** Custom mode: include informational metadata headers as comments */
  includeMetadataComments: boolean;
  /** Custom mode: include default system excluded paths as Disallow lines */
  includeExcludedPaths: boolean;
  /** Custom mode: append custom free-form notes/directives */
  includeCustomContent: boolean;
}

export const DEFAULT_POLICY_SETTINGS: AiTxtPolicySettings = {
  aiTraining: 'disallow',
  aiIndexing: 'allow',
  aiSummarization: 'allow',
  aiSearch: 'allow',
  ragUsage: 'allow',
  commercialUsage: 'disallow',
  attributionRequired: true,
  crawlerPolicies: {
    GPTBot: 'disallow',
    'OAI-SearchBot': 'allow',
    'ChatGPT-User': 'allow',
    'Google-Extended': 'disallow',
    ClaudeBot: 'disallow',
    PerplexityBot: 'allow',
    CCBot: 'disallow',
    'Applebot-Extended': 'disallow',
  },
  mediaPolicies: {
    text: 'disallow',
    images: 'disallow',
    audio: 'disallow',
    video: 'disallow',
    code: 'disallow',
  },
  includeMetadataComments: true,
  includeExcludedPaths: true,
  includeCustomContent: false,
};

export interface AiTxtContentTypeSetting {
  key: string;
  label: string;
  basePath: string;
  enabled: boolean;
  permission: AiTxtPermission;
  description: string;
}

export const DEFAULT_CONTENT_TYPE_SETTINGS: AiTxtContentTypeSetting[] = [
  {
    key: 'pages',
    label: 'Public CMS Pages',
    basePath: '/',
    enabled: true,
    permission: 'allow',
    description: 'General informational and landing pages published in the CMS.',
  },
  {
    key: 'hajj',
    label: 'Hajj Packages',
    basePath: '/hajj-packages',
    enabled: true,
    permission: 'allow',
    description: 'Published Hajj package listings (/hajj-packages) and detail pages (/package/).',
  },
  {
    key: 'umrah',
    label: 'Umrah Packages',
    basePath: '/umrah-packages',
    enabled: true,
    permission: 'allow',
    description: 'Published Umrah package listings (/umrah-packages) and detail pages (/package/).',
  },
  {
    key: 'visa',
    label: 'Visa Services',
    basePath: '/saudi-visa',
    enabled: true,
    permission: 'allow',
    description: 'Saudi Visa information (/saudi-visa) and country visa processing pages (/visa-processing/).',
  },
  {
    key: 'guides',
    label: 'Hajj & Umrah Guides',
    basePath: '/',
    enabled: true,
    permission: 'allow',
    description: 'Educational Hajj and Umrah pilgrimage guides served as root CMS pages.',
  },
  {
    key: 'blog',
    label: 'Blog & Articles',
    basePath: '/blogs',
    enabled: true,
    permission: 'allow',
    description: 'Published travel tips, updates, and pilgrimage articles (/blogs and root article slugs).',
  },
  {
    key: 'destinations',
    label: 'Destinations',
    basePath: '/destinations/',
    enabled: false,
    permission: 'allow',
    description: 'Destination landing pages for Makkah, Madinah, and regional routes.',
  },
  {
    key: 'hotels',
    label: 'Hotel Directory',
    basePath: '/hotels',
    enabled: false,
    permission: 'allow',
    description: 'Public hotel directory listings.',
  },
];

export interface AiTxtDefaultExcludedPath {
  pathPattern: string;
  reason: string;
  isSystem: true;
}

export const DEFAULT_SYSTEM_EXCLUDED_PATHS: AiTxtDefaultExcludedPath[] = [
  { pathPattern: '/admin/', reason: 'Administrative dashboard (private)', isSystem: true },
  { pathPattern: '/api/', reason: 'Backend API endpoints (private)', isSystem: true },
  { pathPattern: '/letstravel', reason: 'Admin sign-in route (private)', isSystem: true },
  { pathPattern: '/_next/', reason: 'Next.js internal build assets', isSystem: true },
  { pathPattern: '/checkout/', reason: 'Transactional flow (if present)', isSystem: true },
  { pathPattern: '/thank-you', reason: 'Post-submission confirmation page', isSystem: true },
];

export interface AiTxtRuleDto {
  id: number;
  siteId: string;
  ruleName: string;
  ruleType: AiTxtRuleType;
  pathPattern: string;
  contentType: string;
  permission: AiTxtPermission;
  description: string | null;
  isActive: boolean;
  priority: number;
  createdBy: string | null;
  updatedBy: string | null;
  createdAt: string | null;
  updatedAt: string | null;
}

export interface AiTxtExcludedPathDto {
  id: number;
  siteId: string;
  pathPattern: string;
  reason: string | null;
  isSystem: boolean;
  createdBy: string | null;
  createdAt: string | null;
  updatedAt: string | null;
}

export interface AiTxtSettingsDto {
  siteId: string;
  enabled: boolean;
  specification: AiTxtSpecificationId;
  specificationVersion: string;
  policyMode: AiTxtPolicyMode;
  websiteName: string;
  websiteDescription: string;
  contentOwner: string;
  contactEmail: string;
  attribution: string;
  copyrightNotice: string;
  licensingUrl: string;
  privacyPolicyUrl: string;
  termsUrl: string;
  policySettings: AiTxtPolicySettings;
  contentTypeSettings: AiTxtContentTypeSetting[];
  customContent: string;
  generatedContent: string;
  publishedContent: string;
  contentHash: string | null;
  configurationVersion: number;
  validationStatus: AiTxtValidationStatus;
  validationErrors: AiTxtValidationCheck[];
  lastGeneratedAt: string | null;
  lastPublishedAt: string | null;
  lastSyncedAt: string | null;
  lastValidatedAt: string | null;
  autoRefreshEnabled: boolean;
  refreshInterval: number;
  createdBy: string | null;
  updatedBy: string | null;
  createdAt: string | null;
  updatedAt: string | null;
}

export interface AiTxtStats {
  totalLines: number;
  directiveLines: number;
  commentLines: number;
  utf8Bytes: number;
  characterCount: number;
  contentHash: string;
  activeRulesCount: number;
  allowRulesCount: number;
  disallowRulesCount: number;
  excludedPathsCount: number;
  crawlerOverridesCount: number;
}

export interface AiTxtConflict {
  severity: 'warning' | 'error';
  code: string;
  message: string;
  pathPattern?: string;
  ruleIds?: number[];
}

export interface AiTxtUnsupportedNotice {
  field: string;
  label: string;
  reason: string;
}

export interface AiTxtValidationCheck {
  id: string;
  label: string;
  status: AiTxtCheckStatus;
  message: string;
  details?: string;
}

export interface AiTxtDetectedModule {
  key: string;
  label: string;
  basePath: string;
  publishedCount: number;
  available: boolean;
}

export interface AiTxtRobotsComparison {
  userAgent: string;
  aiTxtPolicy: AiTxtTriPolicy;
  robotsTxtStatus: 'allowed' | 'disallowed' | 'inherited_allow' | 'inherited_disallow' | 'not_specified';
  matches: boolean;
  note: string;
}

export interface AiTxtGenerationOutput {
  content: string;
  stats: AiTxtStats;
  conflicts: AiTxtConflict[];
  unsupportedNotices: AiTxtUnsupportedNotice[];
  syntaxErrors: string[];
}

export interface AiTxtLogDto {
  id: number;
  siteId: string;
  action: string;
  result: string;
  contentVersion: number;
  contentHash: string | null;
  fileSizeBytes: number;
  errorMessage: string | null;
  userId: string | null;
  hasSnapshot: boolean;
  createdAt: string | null;
}

export interface AiTxtEndpointInfo {
  siteEnvironment: 'staging' | 'production';
  canonicalOrigin: string;
  publicUrl: string;
  contentType: string;
  isPublished: boolean;
  hasUnpublishedChanges: boolean;
  servesStatus: 200 | 404;
  cacheControl: string;
}

export interface AiTxtStatusInfo {
  enabled: boolean;
  migrationRequired: boolean;
  isPublished?: boolean;
  servesStatus?: 200 | 404;
}

export interface LlmsTxtStatusInfo {
  enabled: boolean;
  servesStatus?: 200 | 404;
}

export interface AiTxtAdminOverviewResponse {
  success: true;
  migrationRequired: boolean;
  migrationMessage?: string;
  settings: AiTxtSettingsDto;
  rules: AiTxtRuleDto[];
  excludedPaths: AiTxtExcludedPathDto[];
  stats: AiTxtStats;
  conflicts: AiTxtConflict[];
  unsupportedNotices: AiTxtUnsupportedNotice[];
  crawlers: AiCrawlerDefinition[];
  robotsComparison: AiTxtRobotsComparison[];
  robotsTxtAvailable: boolean;
  detectedModules: AiTxtDetectedModule[];
  endpoint: AiTxtEndpointInfo;
  recentLogs: AiTxtLogDto[];
  specifications: Record<AiTxtSpecificationId, AiTxtSpecDefinition>;
  autoPopulatedDefaults: {
    websiteName: string;
    websiteDescription: string;
    contentOwner: string;
    canonicalOrigin: string;
    privacyPolicyUrl: string;
    termsUrl: string;
  };
}

// ============================================================
// LLMs.txt Shared Types
// ============================================================

export interface LlmsTxtSectionToggles {
  pages: boolean;
  hajjPackages: boolean;
  umrahPackages: boolean;
  visaServices: boolean;
  guides: boolean;
  blogPosts: boolean;
  faqs: boolean;
}

export interface LlmsTxtCustomLink {
  id: string;
  title: string;
  url: string;
  description?: string;
}

export interface LlmsTxtConfig {
  enabled: boolean;
  siteTitle: string;
  summary: string;
  additionalNotes: string;
  sections: LlmsTxtSectionToggles;
  maxLinksPerSection: number;
  customLinks: LlmsTxtCustomLink[];
  excludedPaths: string[];
  lastGeneratedAt: string | null;
  contentHash: string | null;
}

export interface LlmsTxtLinkItem {
  title: string;
  url: string;
  description?: string;
}

export interface LlmsTxtStats {
  totalLines: number;
  utf8Bytes: number;
  totalLinks: number;
  sectionCounts: Record<string, number>;
  contentHash: string;
}

export interface LlmsTxtApiResponse {
  success: true;
  config: LlmsTxtConfig;
  content: string;
  stats: LlmsTxtStats;
  endpoint: {
    canonicalOrigin: string;
    publicUrl: string;
    contentType: string;
    servesStatus: 200 | 404;
  };
}
