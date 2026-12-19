/**
 * Endpoint manifest — THE file to edit when a data source changes.
 *
 * One entry per consumable data source. Loaders never hardcode where data
 * comes from anymore: they read this object through `resolveLocal()` /
 * `resolveResource()` (the remote resolver lives in `menu.service.js`).
 *
 * Per-entry fields:
 *
 * - `enabled`   — `false` skips the source entirely and yields `fallback`.
 * - `mode`      — how to consume it:
 *                 - `'auto'`   → local fixture by default; remote endpoint
 *                                when `PUBLIC_DATA_MODE=api` is set;
 *                 - `'local'`  → always the fixture (no endpoint exists yet);
 *                 - `'remote'` → always the endpoint (ignores the env flag).
 * - `fixture`   — JSON path under `src/data/` (e.g. `'menu.json'` under `src/data/api/`
 *                 or `'config/theme.json'` under `src/data/config/`; `null` → no local origin).
 * - `resource`  — name on the Google Apps Script API (`null` → local-only).
 * - `schema`    — Zod contract every resolved payload must satisfy
 *                 (`null` → not held to the v2 contract, e.g. raw v1 input).
 *                 NOTE: parse failures throw and fail the build; they are
 *                 never converted into `fallback`.
 * - `fallback`  — value returned on TRANSPORT failure only (missing fixture
 *                 file or network error). When a loader parses its local
 *                 path, the fallback must satisfy the entry's schema.
 *
 * To add a new source: drop the JSON in `src/data/api/`, add its schema to
 * `src/storefront/schemas/`, declare the entry here, then call
 * `resolveLocal('<key>')` from your loader.
 */
import {
  combosFileSchema,
  enlacesFileSchema,
  flyersFileSchema,
  galleryFileSchema,
  landingFileSchema,
  menuFileSchema,
  promotionsFileSchema,
  settingsFileSchema,
  themeFileSchema,
  parseFixture,
} from '../schemas';

export const ENDPOINTS = {
  // Remote-capable (mode 'auto' → fixture locally, GAS /public/* endpoint in api mode).
  menu: {
    enabled: true,
    mode: 'auto',
    fixture: 'menu.json',
    resource: '/public/menu',
    schema: menuFileSchema,
    fallback: { data: { blocks: [] } },
  },
  /** Raw v1 price ranges — TEMP join input for legacy v1 payloads only. */
  priceRanges: {
    enabled: true,
    mode: 'auto',
    fixture: null,
    resource: 'price-range',
    schema: null,
    fallback: { data: [] },
  },
  settings: {
    enabled: true,
    mode: 'auto',
    fixture: 'settings.json',
    resource: '/public/settings',
    schema: settingsFileSchema,
    fallback: null,
  },
  combos: {
    enabled: true,
    mode: 'auto',
    fixture: 'combos.json',
    resource: '/public/combos',
    schema: combosFileSchema,
    fallback: { data: [] },
  },
  promotions: {
    enabled: true,
    mode: 'auto',
    fixture: 'promotions.json',
    resource: '/public/promotions',
    schema: promotionsFileSchema,
    fallback: { data: [] },
  },
  theme: {
    enabled: true,
    mode: 'local',
    fixture: 'config/theme.json',
    resource: null,
    schema: themeFileSchema,
    fallback: {
      data: {
        page: {
          background: 'https://picsum.photos/seed/menu-bg/400/400',
          header_bg: null,
          footer_bg: null,
        },
        brand: { logo_url: null },
        share: {
          title: '',
          text: '',
          label: 'Compartir',
          button_title: 'Compartir este menú',
        },
        header: { layout: { logo_position: 'left', show_name: true }, actions: [] },
        blocks: {},
      },
    },
  },
  flyers: {
    enabled: true,
    mode: 'auto',
    fixture: 'flyers.json',
    resource: '/public/flyers',
    schema: flyersFileSchema,
    fallback: { enabled: false, delay_seconds: 20, show_once_per_session: true, items: [] },
  },
  gallery: {
    enabled: true,
    mode: 'auto',
    fixture: 'gallery.json',
    resource: '/public/gallery',
    schema: galleryFileSchema,
    fallback: { data: [] },
  },
  landing: {
    enabled: true,
    mode: 'local',
    fixture: 'config/landing.json',
    resource: null,
    schema: landingFileSchema,
    fallback: { meta: {}, blocks: [] },
  },
  enlaces: {
    enabled: true,
    mode: 'local',
    fixture: 'config/enlaces.json',
    resource: null,
    schema: enlacesFileSchema,
    fallback: { meta: { title: '', tagline: '', logo_url: null, theme: 'dark' }, blocks: [] },
  },
};

// All fixtures and local config, bundled at build time (static rendering only —
// these never reach the client bundle).
const fixtureModules = import.meta.glob('/src/data/{api,config}/*.json', {
  eager: true,
  import: 'default',
});

/**
 * Raw JSON for `fixture`, or `null` when the file is not in the project
 * (transport failure — the caller decides on its fallback).
 *
 * @param {string | null} fixture
 * @returns {unknown | null}
 */
export function loadFixture(fixture) {
  if (!fixture) return null;
  const key = fixture.includes('/') ? `/src/data/${fixture}` : `/src/data/api/${fixture}`;
  const drafts =
    typeof globalThis !== 'undefined' ? globalThis.__menuDevDrafts : null;
  if (drafts && Object.prototype.hasOwnProperty.call(drafts, key)) {
    return drafts[key];
  }
  return fixtureModules[key] ?? null;
}

/**
 * Resolve a local-only entry: disabled / missing file → `fallback`,
 * otherwise the schema-validated fixture (a violation THROWS — it is a
 * contract failure, not a transport failure).
 *
 * @param {keyof typeof ENDPOINTS} name
 * @returns {any} parsed fixture or the entry's fallback
 */
export function resolveLocal(name) {
  const entry = ENDPOINTS[name];
  if (!entry.enabled) return entry.fallback;

  const raw = loadFixture(entry.fixture);
  if (!raw) return entry.fallback;

  return parseFixture(entry.fixture, entry.schema, raw);
}
