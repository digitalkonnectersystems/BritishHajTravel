export const REDIRECT_CODES = [301, 302, 307, 308] as const;
export const normalizeRedirectPath = (path: string) => path.trim().replace(/\/+$/, '') || '/';
export function isExternalHttpUrl(value: string): boolean {
  return /^https?:\/\//i.test(value.trim());
}
export function normalizeRedirectTarget(target: string): string {
  const trimmed = target.trim();
  return isExternalHttpUrl(trimmed) ? trimmed : normalizeRedirectPath(trimmed);
}
export function validRedirectPath(path: unknown): path is string {
  if (typeof path !== 'string' || !path.startsWith('/') || path.startsWith('//') || path.length > 500) return false;
  let decoded: string;
  try { decoded = decodeURIComponent(path); } catch { return false; }
  return !/[\\?#\x00-\x20\x7f]/.test(decoded) && !decoded.includes('//') && !decoded.split('/').some(s => s === '.' || s === '..') &&
    !/^\/(?:admin|api|_next|letstravel|media|images_BHT|img|uploads)(?:\/|$)/i.test(decoded) && !/%(?:2f|5c|25)/i.test(path);
}
export function validRedirectTarget(target: unknown): target is string {
  if (typeof target !== 'string') return false;
  const trimmed = target.trim();
  if (!trimmed || trimmed.length > 1000 || /[\x00-\x1f\x7f]/.test(trimmed)) return false;
  if (isExternalHttpUrl(trimmed)) {
    try {
      const parsed = new URL(trimmed);
      return parsed.protocol === 'http:' || parsed.protocol === 'https:';
    } catch {
      return false;
    }
  }
  return validRedirectPath(trimmed);
}
export function validRedirectRule(source: unknown, destination: unknown, code: number) {
  return (
    validRedirectPath(source) &&
    validRedirectTarget(destination) &&
    normalizeRedirectPath(source).toLowerCase() !== normalizeRedirectTarget(destination).toLowerCase() &&
    REDIRECT_CODES.some(c => c === code)
  );
}
export function createsRedirectLoop(rules: { sourcePath: string; destinationPath: string }[], source: string, destination: string) {
  const normalizedSource = normalizeRedirectPath(source).toLowerCase();
  const normalizedDestination = normalizeRedirectTarget(destination).toLowerCase();
  if (normalizedSource === normalizedDestination) return true;
  if (isExternalHttpUrl(destination)) return false;

  const map = new Map<string, string>();
  for (const rule of rules) {
    const from = normalizeRedirectPath(rule.sourcePath).toLowerCase();
    const to = normalizeRedirectTarget(rule.destinationPath).toLowerCase();
    if (from !== normalizedSource && !isExternalHttpUrl(rule.destinationPath)) {
      map.set(from, to);
    }
  }

  let current = normalizedDestination;
  const visited = new Set<string>([normalizedSource]);
  while (current) {
    if (visited.has(current)) return true;
    visited.add(current);
    const next = map.get(current);
    if (!next) return false;
    current = next;
  }
  return false;
}
export function createsRedirectChain(rules: { sourcePath: string; destinationPath: string }[], source: string, destination: string) {
  if (source === destination) return true;
  const normalizedSource = normalizeRedirectPath(source).toLowerCase();
  const normalizedDestination = normalizeRedirectTarget(destination).toLowerCase();
  const isExternalDest = isExternalHttpUrl(destination);
  return normalizedSource === normalizedDestination || rules.some(rule => {
    const from = normalizeRedirectPath(rule.sourcePath).toLowerCase();
    const to = normalizeRedirectTarget(rule.destinationPath).toLowerCase();
    return from !== normalizedSource && ((!isExternalDest && from === normalizedDestination) || to === normalizedSource);
  });
}
