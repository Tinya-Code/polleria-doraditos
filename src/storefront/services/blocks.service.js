/**
 * Shared block hydration helpers reused by `landing.service.js` and
 * `enlaces.service.js`.
 */

/**
 * Extract visible recommended products (or filter by category name substring).
 *
 * @param {any[]} menuBlocks
 * @param {{ strategy?: 'recommended' | 'category'; categoryFilter?: string | null; maxItems?: number }} [options]
 * @returns {any[]}
 */
export function extractMenuProducts(
  menuBlocks = [],
  { strategy = 'recommended', categoryFilter = null, maxItems = 10 } = {}
) {
  const blocks = Array.isArray(menuBlocks) ? menuBlocks : [];
  let products;

  if (strategy === 'recommended') {
    const filter = categoryFilter ? categoryFilter.toLowerCase() : null;
    products = blocks.flatMap((mb) =>
      (mb.categories ?? []).flatMap((cat) => {
        if (filter && !(cat.name ?? '').toLowerCase().includes(filter)) return [];
        return (cat.products ?? []).filter((p) => p.is_recommended && !p.is_hidden);
      })
    );
  } else {
    const filter = categoryFilter ? categoryFilter.toLowerCase() : null;
    products = blocks.flatMap((mb) =>
      (mb.categories ?? []).flatMap((cat) => {
        const match = !filter || (cat.name ?? '').toLowerCase().includes(filter);
        return match ? (cat.products ?? []).filter((p) => !p.is_hidden) : [];
      })
    );
  }

  return products.slice(0, maxItems);
}

/**
 * Resolve dynamic href / cta_href fields for any shared media/banner/flyer block.
 *
 * @param {any} item
 * @param {(href?: string | null, message?: string | null) => string | null} resolve
 * @returns {any}
 */
export function hydrateMediaItem(item, resolve) {
  return {
    ...item,
    resolved_href: item.href ? resolve(item.href, item.message ?? item.cta_message) : null,
    resolved_cta_href: item.cta_href
      ? resolve(item.cta_href, item.cta_message ?? item.message)
      : null,
  };
}
