import type { RestaurantSettings, SiteSeo } from '../types/menu';

const TIMEZONE_LOCALE_MAP: Record<string, string> = {
  'America/Lima': 'es_PE',
  'America/Bogota': 'es_CO',
  'America/Santiago': 'es_CL',
  'America/Argentina/Buenos_Aires': 'es_AR',
  'America/Mexico_City': 'es_MX',
  'America/Guayaquil': 'es_EC',
  'America/La_Paz': 'es_BO',
};

export interface ResolvedSiteSeo {
  documentTitle: string;
  description: string;
  keywords: string[];
  canonicalUrl: string;
  twitterCard: string;
  siteName: string;
  locale: string;
  lang: string;
  ogImage: string | null;
  jsonLd: string | null;
}

function deriveLocale(language?: string, timezone?: string): string {
  if (timezone && TIMEZONE_LOCALE_MAP[timezone]) {
    return TIMEZONE_LOCALE_MAP[timezone];
  }
  const lang = (language ?? 'es').trim();
  if (lang === 'es') return 'es_PE';
  return lang || 'es';
}

function buildJsonLd(
  seo: SiteSeo,
  siteName: string,
  canonicalUrl: string,
  settings?: RestaurantSettings | null,
): string {
  const businessNode = seo.json_ld ?? {
    '@type': 'Restaurant',
    name: siteName,
    ...(settings?.phone ? { telephone: settings.phone } : {}),
    ...(settings?.address ? { address: settings.address } : {}),
    ...(settings?.currency ? { currenciesAccepted: settings.currency } : {}),
  };

  return JSON.stringify({
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'Organization',
        name: siteName,
        ...(canonicalUrl ? { url: canonicalUrl } : {}),
      },
      businessNode,
    ],
  }).replace(/</g, '\\u003c');
}

/**
 * Resolves document `<head>` SEO metadata from the slim API-owned `seo` object
 * and derives `title_template`, `twitter_card`, `locale`, `canonical_url`, and
 * `json_ld` from `settings` and the current page URL when omitted.
 */
export function resolveSiteSeo(
  seo?: SiteSeo | null,
  settings?: RestaurantSettings | null,
  pageUrl?: URL | null,
  pageTitle?: string,
): ResolvedSiteSeo {
  if (!seo) {
    const locale = deriveLocale(settings?.language, settings?.timezone);
    return {
      documentTitle: pageTitle || settings?.name || '',
      description: '',
      keywords: [],
      canonicalUrl: '',
      twitterCard: 'summary_large_image',
      siteName: settings?.name ?? '',
      locale,
      lang: locale.split('_')[0] || 'es',
      ogImage: null,
      jsonLd: null,
    };
  }

  const siteName = seo.site_name || settings?.name || '';
  const titleTemplate = seo.title_template || (siteName ? `%s | ${siteName}` : '%s');
  const documentTitle =
    pageTitle && pageTitle !== seo.title
      ? titleTemplate.replace('%s', pageTitle)
      : seo.title || titleTemplate.replace('%s', siteName);
  const locale = seo.locale || deriveLocale(settings?.language, settings?.timezone);
  const canonicalUrl =
    seo.canonical_url ||
    (pageUrl && !pageUrl.hostname.includes('example.com') ? pageUrl.href : '');
  const twitterCard = seo.twitter_card || 'summary_large_image';
  const keywords = Array.isArray(seo.keywords) ? seo.keywords : [];
  const ogImage = seo.og_image || null;

  return {
    documentTitle,
    description: seo.description ?? '',
    keywords,
    canonicalUrl,
    twitterCard,
    siteName,
    locale,
    lang: locale.split('_')[0] || 'es',
    ogImage,
    jsonLd: buildJsonLd(seo, siteName, canonicalUrl, settings),
  };
}
