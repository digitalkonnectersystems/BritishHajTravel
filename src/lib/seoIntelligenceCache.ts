import 'server-only';

let seoIntelligenceMemoryCache: unknown = null;

export function getSeoIntelligenceMemoryCache<T>(): T | null {
  return (seoIntelligenceMemoryCache as T | null) ?? null;
}

export function setSeoIntelligenceMemoryCache<T>(value: T): void {
  seoIntelligenceMemoryCache = value ?? null;
}

export function invalidateSeoIntelligenceMemoryCache(): void {
  seoIntelligenceMemoryCache = null;
}
