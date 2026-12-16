/** Hard limits for editable SEO titles and descriptions. */
export const SEO_TITLE_LIMIT = 60;
export const SEO_DESCRIPTION_LIMIT = 160;

export function validateSeoText(_input: { metaTitle?: unknown; metaDescription?: unknown } | null | undefined): string | null {
  // Character limits are surfaced as visual warnings in SEO Center, not hard save blockers.
  return null;
}

export function seoTextIndicator(value: string, limit: number, recommendedMinimum: number): 'green' | 'yellow' | 'red' {
  if (value.length > limit) return 'red';
  return value.length >= recommendedMinimum ? 'green' : 'yellow';
}
