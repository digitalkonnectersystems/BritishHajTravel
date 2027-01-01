/**
 * Pure, deterministic AI.txt generator, validator, conflict detector,
 * and robots.txt read-only comparison parser.
 *
 * ONE shared generation function (`generateAiTxtOutput`) powers preview,
 * publish, download, validation, and the live `/ai.txt` route so output
 * matches byte-for-byte across the entire system.
 */

import crypto from 'node:crypto';
import {
  AI_TXT_SPECIFICATION_ID,
  AI_TXT_SPECIFICATION_VERSION,
  DEFAULT_CONTENT_TYPE_SETTINGS,
  DEFAULT_POLICY_SETTINGS,
  RECOGNIZED_AI_CRAWLERS,
  type AiTxtConflict,
  type AiTxtContentTypeSetting,
  type AiTxtExcludedPathDto,
  type AiTxtGenerationOutput,
  type AiTxtPolicyMode,
  type AiTxtPolicySettings,
  type AiTxtRobotsComparison,
  type AiTxtRuleDto,
  type AiTxtSpecificationId,
  type AiTxtStats,
  type AiTxtTriPolicy,
  type AiTxtUnsupportedNotice,
} from '@/lib/aiTxtTypes';

export interface AiTxtGeneratorInput {
  enabled: boolean;
  specification: AiTxtSpecificationId;
  specificationVersion?: string;
  policyMode: AiTxtPolicyMode;
  websiteName?: string;
  websiteDescription?: string;
  canonicalOrigin?: string;
  contentOwner?: string;
  contactEmail?: string;
  attribution?: string;
  copyrightNotice?: string;
  licensingUrl?: string;
  privacyPolicyUrl?: string;
  termsUrl?: string;
  policySettings?: Partial<AiTxtPolicySettings>;
  contentTypeSettings?: AiTxtContentTypeSetting[];
  rules?: Pick<
    AiTxtRuleDto,
    'id' | 'ruleName' | 'ruleType' | 'pathPattern' | 'contentType' | 'permission' | 'isActive' | 'priority' | 'description'
  >[];
  excludedPaths?: Pick<AiTxtExcludedPathDto, 'pathPattern' | 'reason' | 'isSystem'>[];
  customContent?: string;
}

/** Remove CR/LF and control characters so single-line headers/comments cannot be injected. */
export function sanitizeSingleLine(value: unknown, maxLength = 500): string {
  if (typeof value !== 'string') return '';
  return value
    .replace(/[\r\n\0]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLength);
}

/** Validates and normalizes an optional http/https URL (rejects javascript:, data:, etc.). */
export function normalizeOptionalHttpUrl(raw: unknown): { value: string; valid: boolean } {
  if (raw === undefined || raw === null) return { value: '', valid: true };
  if (typeof raw !== 'string') return { value: '', valid: false };
  const trimmed = raw.trim();
  if (!trimmed) return { value: '', valid: true };
  if (/[\r\n\0]/.test(trimmed)) return { value: '', valid: false };
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return { value: '', valid: false };
    }
    return { value: parsed.toString(), valid: true };
  } catch {
    return { value: '', valid: false };
  }
}

/** Strictly normalizes and validates a site path pattern such as `/admin/` or `/blog/*.html`. */
export function normalizeAiTxtPath(raw: unknown): { valid: boolean; path: string; error?: string } {
  if (typeof raw !== 'string') {
    return { valid: false, path: '', error: 'Path pattern must be a string.' };
  }
  const trimmed = raw.trim();
  if (!trimmed) {
    return { valid: false, path: '', error: 'Path pattern cannot be empty.' };
  }
  if (/[\r\n\t\0]/.test(trimmed)) {
    return { valid: false, path: '', error: 'Path pattern must not contain newlines or control characters.' };
  }
  if (/\s/.test(trimmed)) {
    return { valid: false, path: '', error: 'Path pattern must not contain whitespace.' };
  }
  if (trimmed.length > 500) {
    return { valid: false, path: '', error: 'Path pattern exceeds 500 characters.' };
  }
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed) || trimmed.startsWith('//')) {
    return { valid: false, path: '', error: 'Path pattern must be a relative path starting with /.' };
  }
  if (trimmed.includes('..')) {
    return { valid: false, path: '', error: 'Path pattern must not contain parent traversal (..).' };
  }
  const normalized = trimmed.startsWith('/') ? trimmed : `/${trimmed}`;
  // Reject dangerous or directive-breaking characters
  if (/[<>"]/.test(normalized)) {
    return { valid: false, path: '', error: 'Path pattern contains unsupported characters.' };
  }
  return { valid: true, path: normalized };
}

/** Deterministic SHA-256 hex digest of UTF-8 text. */
export function computeContentHash(content: string): string {
  return crypto.createHash('sha256').update(content, 'utf8').digest('hex');
}

/** Compute deterministic UTF-8 stats for generated output. */
export function computeAiTxtStats(
  content: string,
  meta: {
    activeRulesCount: number;
    allowRulesCount: number;
    disallowRulesCount: number;
    excludedPathsCount: number;
    crawlerOverridesCount: number;
  }
): AiTxtStats {
  const lines = content.length > 0 ? content.replace(/\n$/, '').split('\n') : [];
  let directiveLines = 0;
  let commentLines = 0;
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    if (trimmed.startsWith('#')) commentLines++;
    else if (trimmed.includes(':')) directiveLines++;
  }
  return {
    totalLines: lines.length,
    directiveLines,
    commentLines,
    utf8Bytes: Buffer.byteLength(content, 'utf8'),
    characterCount: content.length,
    contentHash: computeContentHash(content),
    activeRulesCount: meta.activeRulesCount,
    allowRulesCount: meta.allowRulesCount,
    disallowRulesCount: meta.disallowRulesCount,
    excludedPathsCount: meta.excludedPathsCount,
    crawlerOverridesCount: meta.crawlerOverridesCount,
  };
}

/** Merge partial stored policy settings safely with defaults. */
export function mergePolicySettings(partial?: Partial<AiTxtPolicySettings> | null): AiTxtPolicySettings {
  const p = partial && typeof partial === 'object' ? partial : {};
  return {
    aiTraining: normalizeTriPolicy(p.aiTraining, DEFAULT_POLICY_SETTINGS.aiTraining),
    aiIndexing: normalizeTriPolicy(p.aiIndexing, DEFAULT_POLICY_SETTINGS.aiIndexing),
    aiSummarization: normalizeTriPolicy(p.aiSummarization, DEFAULT_POLICY_SETTINGS.aiSummarization),
    aiSearch: normalizeTriPolicy(p.aiSearch, DEFAULT_POLICY_SETTINGS.aiSearch),
    ragUsage: normalizeTriPolicy(p.ragUsage, DEFAULT_POLICY_SETTINGS.ragUsage),
    commercialUsage: normalizeTriPolicy(p.commercialUsage, DEFAULT_POLICY_SETTINGS.commercialUsage),
    attributionRequired:
      typeof p.attributionRequired === 'boolean'
        ? p.attributionRequired
        : DEFAULT_POLICY_SETTINGS.attributionRequired,
    crawlerPolicies: {
      ...DEFAULT_POLICY_SETTINGS.crawlerPolicies,
      ...(p.crawlerPolicies && typeof p.crawlerPolicies === 'object'
        ? Object.fromEntries(
            Object.entries(p.crawlerPolicies).map(([agent, val]) => [
              sanitizeSingleLine(agent, 64),
              normalizeTriPolicy(val, 'unspecified'),
            ])
          )
        : {}),
    },
    mediaPolicies: {
      text: normalizeTriPolicy(p.mediaPolicies?.text, DEFAULT_POLICY_SETTINGS.mediaPolicies.text),
      images: normalizeTriPolicy(p.mediaPolicies?.images, DEFAULT_POLICY_SETTINGS.mediaPolicies.images),
      audio: normalizeTriPolicy(p.mediaPolicies?.audio, DEFAULT_POLICY_SETTINGS.mediaPolicies.audio),
      video: normalizeTriPolicy(p.mediaPolicies?.video, DEFAULT_POLICY_SETTINGS.mediaPolicies.video),
      code: normalizeTriPolicy(p.mediaPolicies?.code, DEFAULT_POLICY_SETTINGS.mediaPolicies.code),
    },
    includeMetadataComments:
      typeof p.includeMetadataComments === 'boolean'
        ? p.includeMetadataComments
        : DEFAULT_POLICY_SETTINGS.includeMetadataComments,
    includeExcludedPaths:
      typeof p.includeExcludedPaths === 'boolean'
        ? p.includeExcludedPaths
        : DEFAULT_POLICY_SETTINGS.includeExcludedPaths,
    includeCustomContent:
      typeof p.includeCustomContent === 'boolean'
        ? p.includeCustomContent
        : DEFAULT_POLICY_SETTINGS.includeCustomContent,
  };
}

function normalizeTriPolicy(value: unknown, fallback: AiTxtTriPolicy): AiTxtTriPolicy {
  if (value === 'allow' || value === 'disallow' || value === 'unspecified') return value;
  return fallback;
}

/** Detect conflicting or duplicate active rules and excluded-path overlaps. */
export function detectRuleConflicts(
  rules: Pick<AiTxtRuleDto, 'id' | 'ruleName' | 'pathPattern' | 'permission' | 'isActive' | 'ruleType'>[],
  excludedPaths: Pick<AiTxtExcludedPathDto, 'pathPattern'>[]
): AiTxtConflict[] {
  const conflicts: AiTxtConflict[] = [];
  const active = rules.filter((r) => r.isActive);
  const byPath = new Map<string, typeof active>();

  for (const rule of active) {
    const norm = normalizeAiTxtPath(rule.pathPattern);
    if (!norm.valid) {
      conflicts.push({
        severity: 'error',
        code: 'invalid_path',
        message: `Rule "${rule.ruleName}" has an invalid path pattern: ${norm.error}`,
        pathPattern: rule.pathPattern,
        ruleIds: [rule.id],
      });
      continue;
    }
    const list = byPath.get(norm.path) ?? [];
    list.push(rule);
    byPath.set(norm.path, list);
  }

  for (const [pathPattern, group] of byPath.entries()) {
    const permissions = new Set(group.map((g) => g.permission));
    if (permissions.size > 1) {
      conflicts.push({
        severity: 'error',
        code: 'contradictory_rules',
        message: `Path "${pathPattern}" has both allow and disallow rules (${group.map((g) => g.ruleName).join(', ')}).`,
        pathPattern,
        ruleIds: group.map((g) => g.id),
      });
    } else if (group.length > 1) {
      conflicts.push({
        severity: 'warning',
        code: 'duplicate_rules',
        message: `Path "${pathPattern}" is defined ${group.length} times (${group.map((g) => g.ruleName).join(', ')}).`,
        pathPattern,
        ruleIds: group.map((g) => g.id),
      });
    }
  }

  // Warn if an active Allow rule targets a path that is also in Excluded Paths
  const excludedSet = new Set(
    excludedPaths.map((e) => normalizeAiTxtPath(e.pathPattern)).filter((n) => n.valid).map((n) => n.path)
  );
  for (const rule of active) {
    if (rule.permission !== 'allow') continue;
    const norm = normalizeAiTxtPath(rule.pathPattern);
    if (!norm.valid) continue;
    for (const excl of excludedSet) {
      if (norm.path === excl || (excl.endsWith('/') && norm.path.startsWith(excl))) {
        conflicts.push({
          severity: 'warning',
          code: 'allow_conflicts_with_excluded',
          message: `Allow rule "${rule.ruleName}" (${norm.path}) overlaps excluded path "${excl}". Disallow takes precedence in output.`,
          pathPattern: norm.path,
          ruleIds: [rule.id],
        });
      }
    }
  }

  return conflicts;
}

/**
 * List internal policy fields that are NOT natively enforceable directives in
 * the selected specification so the UI never misleads administrators or
 * silently converts one policy into another.
 */
export function buildUnsupportedNotices(
  specification: AiTxtSpecificationId,
  policyMode: AiTxtPolicyMode,
  input: AiTxtGeneratorInput,
  policy: AiTxtPolicySettings
): AiTxtUnsupportedNotice[] {
  const notices: AiTxtUnsupportedNotice[] = [];

  if (policyMode === 'spawning') {
    if (specification === 'spawning-ai-txt') {
      notices.push({
        field: 'purposePolicies',
        label: 'Granular purpose flags (AI Indexing, Summarization, Search, RAG, Commercial Usage)',
        reason:
          'Spawning AI.txt uses User-Agent/Allow/Disallow blocks. Granular purpose fields are emitted only as informational comments or managed in Custom mode — they are not silently converted into Disallow rules.',
      });
    }
    if (policy.attributionRequired) {
      notices.push({
        field: 'attributionRequired',
        label: 'Attribution requirement',
        reason: 'Informational metadata only; not enforced by AI crawlers.',
      });
    }
    if (input.licensingUrl?.trim()) {
      notices.push({
        field: 'licensingUrl',
        label: 'Licensing URL',
        reason: 'Informational metadata only; not part of Spawning AI.txt enforcement directives.',
      });
    }
    if (input.copyrightNotice?.trim()) {
      notices.push({
        field: 'copyrightNotice',
        label: 'Copyright notice',
        reason: 'Emitted as a comment only; not a machine-enforced directive.',
      });
    }
    if (input.contactEmail?.trim()) {
      notices.push({
        field: 'contactEmail',
        label: 'Contact email',
        reason: 'Emitted as a comment only; ensure it is a public contact address.',
      });
    }
  }

  notices.push({
    field: 'enforcement',
    label: 'Crawler compliance notice',
    reason:
      'ai.txt is an informal draft/community convention. Major crawlers honor robots.txt (RFC 9309) rather than ai.txt, and publishing ai.txt does not guarantee enforcement or search ranking changes.',
  });

  return notices;
}

const HTML_MARKUP_REGEX =
  /<!doctype\b|<\/[a-z][a-z0-9-]*\s*>|<(?:script|style|html|head|body|title|meta|link|iframe|object|embed|svg|form|input|button|textarea|select|div|span|p|a|img|h[1-6]|ul|ol|li|table|tr|td|th|br|hr|pre|code|blockquote|section|article|header|footer|nav|main|aside|video|audio|source|canvas)(?=\s|\/?>)[^>]*>/i;

/**
 * Validates raw generated AI.txt text for syntax hygiene.
 */
export function validateAiTxtSyntax(content: string): string[] {
  const errors: string[] = [];
  if (!content || !content.trim()) {
    errors.push('Generated AI.txt content is empty.');
    return errors;
  }
  if (content.includes('\0')) {
    errors.push('Content contains null bytes.');
  }
  if (HTML_MARKUP_REGEX.test(content)) {
    errors.push('Content appears to contain HTML markup.');
  }

  const lines = content.split('\n');
  lines.forEach((rawLine, idx) => {
    const lineNum = idx + 1;
    const trimmed = rawLine.trim();
    if (!trimmed || trimmed.startsWith('#')) return;
    const colonIdx = trimmed.indexOf(':');
    if (colonIdx <= 0) {
      errors.push(`Line ${lineNum}: Expected a "Directive: value" line or # comment.`);
      return;
    }
    const directive = trimmed.slice(0, colonIdx).trim();
    const value = trimmed.slice(colonIdx + 1).trim();
    if (!/^[A-Za-z][A-Za-z0-9_-]*$/.test(directive)) {
      errors.push(`Line ${lineNum}: Invalid directive name "${directive}".`);
    }
    if (!value) {
      errors.push(`Line ${lineNum}: Directive "${directive}" has an empty value.`);
    }
    if ((directive.toLowerCase() === 'allow' || directive.toLowerCase() === 'disallow') && !value.startsWith('/')) {
      errors.push(`Line ${lineNum}: "${directive}" path "${value}" must start with "/".`);
    }
  });

  return errors;
}

/**
 * Pure, deterministic AI.txt serializer.
 * Guarantees identical byte output for identical inputs across preview, publish,
 * validation, download, and `/ai.txt`.
 */
export function generateAiTxtOutput(input: AiTxtGeneratorInput): AiTxtGenerationOutput {
  const specification: AiTxtSpecificationId =
    input.specification === 'ietf-ai-txt-draft' ? 'ietf-ai-txt-draft' : AI_TXT_SPECIFICATION_ID;
  const specVersion = sanitizeSingleLine(input.specificationVersion || AI_TXT_SPECIFICATION_VERSION, 16) || '1.0';
  const policyMode: AiTxtPolicyMode = input.policyMode === 'custom' ? 'custom' : 'spawning';
  const policy = mergePolicySettings(input.policySettings);
  const contentTypes =
    Array.isArray(input.contentTypeSettings) && input.contentTypeSettings.length > 0
      ? input.contentTypeSettings
      : DEFAULT_CONTENT_TYPE_SETTINGS;
  const rules = Array.isArray(input.rules) ? input.rules : [];
  const excludedPaths = Array.isArray(input.excludedPaths) ? input.excludedPaths : [];

  const sortedActiveRules = [...rules]
    .filter((r) => r.isActive)
    .sort((a, b) => (a.priority ?? 0) - (b.priority ?? 0) || a.id - b.id);

  const conflicts = detectRuleConflicts(rules, excludedPaths);
  const unsupportedNotices = buildUnsupportedNotices(specification, policyMode, input, policy);

  const lines: string[] = [];
  const pushComment = (label: string, val?: string) => {
    const clean = sanitizeSingleLine(val, 400);
    if (clean) lines.push(`# ${label}: ${clean}`);
  };

  // Header comments (strictly informational, no timestamps so hashes stay deterministic)
  lines.push('# AI.txt — Machine-readable AI usage preferences');
  lines.push(`# Specification: ${specification} v${specVersion} (${policyMode === 'custom' ? 'Custom Policy Mode' : 'Specification-Compatible Mode'})`);
  lines.push('# Note: ai.txt is an informal advisory file; crawler compliance is not guaranteed.');
  lines.push('# For crawler enforcement directives, configure robots.txt (RFC 9309).');

  const showMetadata = policyMode === 'spawning' || policy.includeMetadataComments;
  if (showMetadata) {
    const siteName = sanitizeSingleLine(input.websiteName, 160);
    const siteDesc = sanitizeSingleLine(input.websiteDescription, 300);
    const canonicalOrigin = normalizeOptionalHttpUrl(input.canonicalOrigin).value;
    const owner = sanitizeSingleLine(input.contentOwner, 160);
    const email = sanitizeSingleLine(input.contactEmail, 160);
    const attribution = sanitizeSingleLine(input.attribution, 300);
    const copyright = sanitizeSingleLine(input.copyrightNotice, 300);
    const licensingUrl = normalizeOptionalHttpUrl(input.licensingUrl).value;
    const privacyUrl = normalizeOptionalHttpUrl(input.privacyPolicyUrl).value;
    const termsUrl = normalizeOptionalHttpUrl(input.termsUrl).value;

    if (siteName || siteDesc || canonicalOrigin || owner || email || attribution || copyright || licensingUrl || privacyUrl || termsUrl) {
      lines.push('');
      pushComment('Site', siteName);
      pushComment('Description', siteDesc);
      pushComment('URL', canonicalOrigin);
      pushComment('Content-Owner', owner);
      pushComment('Contact', email);
      pushComment('Attribution', attribution);
      pushComment('Copyright', copyright);
      pushComment('Licensing', licensingUrl);
      pushComment('Privacy-Policy', privacyUrl);
      pushComment('Terms', termsUrl);
    }
  }

  // Informational summary of granular policy preferences in Spawning mode (never converted silently)
  if (specification === 'ietf-ai-txt-draft') {
    lines.push('');
    lines.push(`Spec-Version: ${specVersion}`);
    const siteName = sanitizeSingleLine(input.websiteName, 160);
    const canonicalOrigin = normalizeOptionalHttpUrl(input.canonicalOrigin).value;
    if (siteName) lines.push(`Site-Name: ${siteName}`);
    if (canonicalOrigin) lines.push(`Site-URL: ${canonicalOrigin}`);
    if (policy.aiTraining !== 'unspecified') {
      lines.push(`Training: ${policy.aiTraining === 'disallow' ? 'deny' : 'allow'}`);
    }
    const mediaKeys: Array<keyof AiTxtPolicySettings['mediaPolicies']> = ['text', 'images', 'audio', 'video', 'code'];
    for (const key of mediaKeys) {
      const val = policy.mediaPolicies[key];
      if (val !== 'unspecified') {
        const header = key.charAt(0).toUpperCase() + key.slice(1);
        lines.push(`${header}: ${val === 'disallow' ? 'deny' : 'allow'}`);
      }
    }
  } else if (policyMode === 'custom') {
    lines.push('');
    lines.push('# Declared Policy Preferences (informational / custom mode)');
    pushComment('AI-Training', policy.aiTraining);
    pushComment('AI-Indexing', policy.aiIndexing);
    pushComment('AI-Summarization', policy.aiSummarization);
    pushComment('AI-Search', policy.aiSearch);
    pushComment('RAG-Usage', policy.ragUsage);
    pushComment('Commercial-Usage', policy.commercialUsage);
    pushComment('Attribution-Required', policy.attributionRequired ? 'yes' : 'no');
  }

  // Deduplicated normalized paths
  const allowPathSet = new Set<string>();
  const disallowPathSet = new Set<string>();

  // Content-type base paths
  for (const ct of contentTypes) {
    if (!ct.enabled) continue;
    const norm = normalizeAiTxtPath(ct.basePath);
    if (!norm.valid) continue;
    if (ct.permission === 'disallow') {
      disallowPathSet.add(norm.path);
    } else {
      allowPathSet.add(norm.path);
    }
  }

  // Explicit active rules
  let allowRulesCount = 0;
  let disallowRulesCount = 0;
  for (const rule of sortedActiveRules) {
    const norm = normalizeAiTxtPath(rule.pathPattern);
    if (!norm.valid) continue;
    if (rule.permission === 'disallow') {
      disallowRulesCount++;
      disallowPathSet.add(norm.path);
    } else {
      allowRulesCount++;
      allowPathSet.add(norm.path);
    }
  }

  // Excluded paths (always Disallow; takes precedence over Allow)
  const includeExcluded = policyMode === 'spawning' || policy.includeExcludedPaths;
  let excludedPathsCount = 0;
  if (includeExcluded) {
    for (const excl of excludedPaths) {
      const norm = normalizeAiTxtPath(excl.pathPattern);
      if (!norm.valid) continue;
      excludedPathsCount++;
      disallowPathSet.add(norm.path);
      allowPathSet.delete(norm.path);
    }
  }

  // Remove any allow path also explicitly disallowed so output stays unambiguous
  for (const d of disallowPathSet) {
    allowPathSet.delete(d);
  }

  // Default User-Agent: * block
  lines.push('');
  lines.push('User-Agent: *');
  if (allowPathSet.size === 0 && disallowPathSet.size === 0) {
    lines.push(policy.aiTraining === 'disallow' ? 'Disallow: /' : 'Allow: /');
  } else if (policy.aiTraining === 'disallow' && !disallowPathSet.has('/') && allowPathSet.size === 0) {
    lines.push('Disallow: /');
  } else {
    for (const path of Array.from(allowPathSet).sort()) {
      lines.push(`Allow: ${path}`);
    }
    for (const path of Array.from(disallowPathSet).sort()) {
      lines.push(`Disallow: ${path}`);
    }
  }

  // Per-crawler explicit User-Agent blocks
  let crawlerOverridesCount = 0;
  const knownAgents = RECOGNIZED_AI_CRAWLERS.map((c) => c.userAgent);
  const allAgents = Array.from(new Set([...knownAgents, ...Object.keys(policy.crawlerPolicies)]));
  const disallowPathsForAllowBlock = Array.from(disallowPathSet)
    .filter((d) => d !== '/')
    .sort();

  for (const agent of allAgents) {
    const cleanAgent = sanitizeSingleLine(agent, 64);
    if (!cleanAgent || cleanAgent === '*') continue;
    const pref = policy.crawlerPolicies[agent];
    if (!pref || pref === 'unspecified') continue;
    crawlerOverridesCount++;
    lines.push('');
    lines.push(`User-Agent: ${cleanAgent}`);
    if (pref === 'disallow') {
      lines.push('Disallow: /');
    } else {
      // Allow public paths while still protecting excluded paths, disallow rules, and disallowed content types
      lines.push('Allow: /');
      for (const disallowed of disallowPathsForAllowBlock) {
        lines.push(`Disallow: ${disallowed}`);
      }
    }
  }

  // Optional custom content (only in custom mode when explicitly enabled)
  if (policyMode === 'custom' && policy.includeCustomContent && input.customContent?.trim()) {
    lines.push('');
    lines.push('# Custom Notes / Additional Declarations');
    const customLines = input.customContent
      .replace(/\r\n/g, '\n')
      .replace(/\r/g, '\n')
      .split('\n')
      .slice(0, 200);
    for (const raw of customLines) {
      const cleaned = raw.replace(/\0/g, '').trimEnd();
      if (!cleaned) continue;
      // Preserve comments and valid "Key: Value" directives; comment out arbitrary prose
      if (cleaned.startsWith('#') || /^[A-Za-z][A-Za-z0-9_-]*:\s+.+/.test(cleaned)) {
        lines.push(cleaned);
      } else {
        lines.push(`# ${cleaned}`);
      }
    }
  }

  const content = `${lines.join('\n')}\n`;
  const syntaxErrors = validateAiTxtSyntax(content);
  const stats = computeAiTxtStats(content, {
    activeRulesCount: sortedActiveRules.length,
    allowRulesCount,
    disallowRulesCount,
    excludedPathsCount,
    crawlerOverridesCount,
  });

  return {
    content,
    stats,
    conflicts,
    unsupportedNotices,
    syntaxErrors,
  };
}

/**
 * Read-only parser comparing AI.txt per-crawler preferences against the
 * current live robots.txt output (never modifies robots.txt).
 */
export function compareAiTxtWithRobotsTxt(
  robotsTxtContent: string | null,
  policySettings?: Partial<AiTxtPolicySettings> | null
): AiTxtRobotsComparison[] {
  const policy = mergePolicySettings(policySettings);
  const blocks = new Map<string, { allow: string[]; disallow: string[] }>();

  if (robotsTxtContent && typeof robotsTxtContent === 'string') {
    let currentAgents: string[] = [];
    for (const rawLine of robotsTxtContent.split(/\r?\n/)) {
      const line = rawLine.replace(/#.*$/, '').trim();
      if (!line) {
        currentAgents = [];
        continue;
      }
      const colonIdx = line.indexOf(':');
      if (colonIdx <= 0) continue;
      const key = line.slice(0, colonIdx).trim().toLowerCase();
      const val = line.slice(colonIdx + 1).trim();
      if (key === 'user-agent') {
        const agent = val.toLowerCase();
        currentAgents.push(agent);
        if (!blocks.has(agent)) blocks.set(agent, { allow: [], disallow: [] });
      } else if ((key === 'allow' || key === 'disallow') && currentAgents.length > 0) {
        for (const agent of currentAgents) {
          const entry = blocks.get(agent)!;
          entry[key].push(val);
        }
      }
    }
  }

  const wildcard = blocks.get('*');

  return RECOGNIZED_AI_CRAWLERS.map((crawler) => {
    const aiTxtPolicy: AiTxtTriPolicy = policy.crawlerPolicies[crawler.userAgent] ?? 'unspecified';
    const specific = blocks.get(crawler.userAgent.toLowerCase());
    let robotsTxtStatus: AiTxtRobotsComparison['robotsTxtStatus'] = 'not_specified';

    if (specific) {
      if (specific.disallow.includes('/')) robotsTxtStatus = 'disallowed';
      else if (specific.allow.includes('/')) robotsTxtStatus = 'allowed';
    } else if (wildcard) {
      if (wildcard.disallow.includes('/')) robotsTxtStatus = 'inherited_disallow';
      else if (wildcard.allow.includes('/')) robotsTxtStatus = 'inherited_allow';
    }

    const robotsAllows = robotsTxtStatus === 'allowed' || robotsTxtStatus === 'inherited_allow';
    const robotsDisallows = robotsTxtStatus === 'disallowed' || robotsTxtStatus === 'inherited_disallow';
    const matches =
      aiTxtPolicy === 'unspecified' ||
      (aiTxtPolicy === 'allow' && robotsAllows) ||
      (aiTxtPolicy === 'disallow' && robotsDisallows);

    let note = 'No robots.txt data available for comparison.';
    if (robotsTxtContent) {
      if (matches) {
        note =
          aiTxtPolicy === 'unspecified'
            ? 'No explicit AI.txt override set.'
            : 'Aligned with current robots.txt policy.';
      } else {
        note =
          robotsDisallows && aiTxtPolicy === 'allow'
            ? 'robots.txt currently blocks this crawler while AI.txt marks it allow.'
            : 'robots.txt allows this crawler while AI.txt marks it disallow. Note: crawlers enforce robots.txt, not AI.txt.';
      }
    }

    return {
      userAgent: crawler.userAgent,
      aiTxtPolicy,
      robotsTxtStatus,
      matches,
      note,
    };
  });
}
