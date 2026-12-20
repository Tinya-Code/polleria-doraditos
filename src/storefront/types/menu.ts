/**
 * Storefront data shapes — the API v2 contract (doc/proposal-api-v2.md §2).
 *
 * Runtime validation lives in `src/storefront/schemas/` (Zod): every fixture
 * is parsed at its loader boundary and a violation fails the build. Keep this
 * file in sync with those schemas — this file owns the DOCUMENTATION, the
 * schemas own the ENFORCEMENT.
 *
 * Every type is near-1:1 with the payload `menu.service.js` /
 * `restaurant.service.js` emit: v2 responses are self-contained (embedded
 * price ranges, real numbers, unified combo/promotion shape) and carry a
 * `seo` block. Pages load these values once and hand them to components as
 * props — components never fetch.
 */

import type { PRODUCT_CARD_DESIGNS, PRODUCT_CARD_STATES } from '../schemas/menu.schema';
import type { COMBO_CARD_DESIGNS, PROMOTION_CARD_DESIGNS } from '../schemas/offers.schema';

/**
 * Canonical product-card design key — derived from the schema enum
 * (`PRODUCT_CARD_DESIGNS`), so the nomenclature has exactly ONE source:
 * the schema rejects unknown keys in data, `cards/registry.ts` requires a
 * registered component per key (exhaustive `Record`).
 */
export type ProductCardDesign = (typeof PRODUCT_CARD_DESIGNS)[number];

/** Product-state a category can map to a design (price range × image). */
export type ProductCardState = (typeof PRODUCT_CARD_STATES)[number];

/** Per-category declarative design map: state → design key (all optional). */
export type CategoryCardMap = Partial<Record<ProductCardState, ProductCardDesign>>;

/** Combo-card design key — derived from `COMBO_CARD_DESIGNS` (offers.schema.ts). */
export type ComboCardDesign = (typeof COMBO_CARD_DESIGNS)[number];

/** Promotion-card design key — derived from `PROMOTION_CARD_DESIGNS`. */
export type PromotionCardDesign = (typeof PROMOTION_CARD_DESIGNS)[number];

/** One quantity option of an embedded price range. */
export interface PriceRangeEntry {
  /** Unit count. */
  qty: number;
  /** Unit price. */
  price: number;
  /** Optional bonus label rendered under the quantity (v1 raw value may be numeric). */
  bonus?: string | number;
  /** Display label for named sizes ("Familiar"); overrides the qty wording. */
  label?: string;
}

/** A product's size/quantity ladder, embedded in the product itself. */
export interface ResolvedPriceRange {
  id: string;
  name?: string;
  entries: PriceRangeEntry[];
  /** API-owned singular/plural unit wording ("Unidad"/"Unidades"). */
  units_label?: { one: string; other: string };
  /** Computed by the API — the UI derives nothing. */
  min_price: number;
  /** Computed by the API — the UI derives nothing. */
  max_price: number;
}

/** Per-item image (products carry an optional `cloudinary_id`). */
export interface MenuImage {
  url: string;
  alt: string;
  cloudinary_id?: string;
}

/** Optional per-item SEO overrides. */
export interface SeoBlock {
  title: string | null;
  description: string | null;
}

/** One product row (`menu` → `categories[].products[]`). */
export interface MenuProduct {
  id: string;
  slug?: string;
  name: string;
  description: string;
  image: MenuImage;
  /** Flat price, or `price_range.min_price` when a range exists. */
  price: number;
  /** Full embedded content; `null` for flat products (always present). */
  price_range: ResolvedPriceRange | null;
  /** Short suffix next to the price (e.g. `"x2"`); `null` when unused. */
  qty_label: string | null;
  is_recommended: boolean;
  is_hidden: boolean;
  category_id: string;
  seo?: SeoBlock;
}

/** One category rendered as a section (`menu` → `blocks[].categories[]`). */
export interface MenuCategory {
  id: string;
  name: string;
  description?: string | null;
  slug?: string;
  seo?: SeoBlock;
  block_id?: string;
  /** Declarative card design per product-state (see `ProductCardDesign`). */
  card?: CategoryCardMap;
  /** Always an array: `MenuService.getMenu()` normalises it. */
  products: MenuProduct[];
}

/** One menu block (`menu` → `data.blocks[]`), already normalised. */
export interface MenuBlock {
  id: string;
  categories: MenuCategory[];
}

/** Image shared by combos and promotions. */
export interface OfferImage {
  url: string;
  alt: string;
}

/** One combo (`combos` resource). */
export interface Combo {
  id: string;
  slug?: string;
  name: string;
  description: string;
  /** Structured listing of what the combo includes (rendered as a list). */
  includes?: string[];
  /** Declarative card design key (derived from `COMBO_CARD_DESIGNS`). */
  card?: ComboCardDesign;
  image: OfferImage;
  price: number;
  /** Combos never carry a compare-at price. */
  price_before: null;
  seo?: SeoBlock;
}

/** One promotion (`promotions` resource). */
export interface Promotion {
  id: string;
  slug?: string;
  name: string;
  description: string;
  /** Structured listing of what the promotion includes (rendered as a list). */
  includes?: string[];
  /** Declarative card design key (derived from `PROMOTION_CARD_DESIGNS`). */
  card?: PromotionCardDesign;
  image: OfferImage;
  /** Effective (discounted) selling price. */
  price: number;
  /** Compare-at price shown struck through; `null` when not discounted. */
  price_before: number | null;
  /** ISO date, optional — only when the API knows an expiry. */
  valid_until: string | null;
  seo?: SeoBlock;
}

/** Anything the cart accepts as a line (`add-to-cart` payload). */
export type OrderableProduct = MenuProduct | Combo | Promotion;

export type DecorationSlot = 'left' | 'right' | 'extra';
export type DecorationType = 'image' | 'rail' | 'group' | 'custom';
export type DecorationAnchor = 'top' | 'center' | 'bottom';
export type MenuLayoutPreset =
  | 'full'
  | 'decor-left'
  | 'decor-right'
  | 'decor-right-wide'
  | 'centered'
  | 'split-extra';

export interface MenuDefaultLayout {
  preset?: MenuLayoutPreset;
  cols_mobile?: 1 | 2;
  cols_desktop?: 1 | 2 | 3 | 4 | 5;
  gap?: 'sm' | 'md' | 'lg';
}

export interface CategoryBlockLayoutConfig extends MenuDefaultLayout {
  decorations?: DecorationItem[];
}

export interface MenuBlockLayoutConfig extends MenuDefaultLayout {
  category_gap?: 'sm' | 'md' | 'lg';
  decorations?: DecorationItem[];
  categories?: Record<string, CategoryBlockLayoutConfig>;
}

export interface DecorationPosition {
  anchor?: DecorationAnchor;
  offset_x?: number;
  offset_y?: number;
  width?: number;
}

export interface BaseDecorationItem {
  slot: DecorationSlot;
  containerClass?: string;
  show_mobile?: boolean;
  show_desktop?: boolean;
}

export interface ImageDecorationItem extends BaseDecorationItem {
  type: 'image';
  src: string;
  alt?: string;
  class?: string;
  animation?: 'parallax' | string;
  attrs?: Record<string, string>;
  offset_x?: number;
  offset_y?: number;
  width?: number;
  anchor?: DecorationAnchor;
  mobile?: DecorationPosition;
  desktop?: DecorationPosition;
}

export interface RailDecorationItem extends BaseDecorationItem {
  type: 'rail';
  items: string[];
  attrs?: Record<string, string>;
}

export interface GroupDecorationImage {
  src: string;
  alt?: string;
  class?: string;
  animation?: 'parallax' | string;
  offset_x?: number;
  offset_y?: number;
  width?: number;
  anchor?: DecorationAnchor;
  mobile?: DecorationPosition;
  desktop?: DecorationPosition;
}

export interface GroupDecorationItem extends BaseDecorationItem {
  type: 'group';
  images: GroupDecorationImage[];
}

export type DecorationItem = ImageDecorationItem | RailDecorationItem | GroupDecorationItem;

/** Icon names a header action can render (`header-actions.astro` maps them). */
export type HeaderActionIcon = 'images' | 'map-pin' | 'utensils' | 'whatsapp';

/**
 * One button in the brand header (`theme.header.actions`) — a discriminated
 * union on `type`, mirroring `headerActionSchema`.
 */
export type HeaderAction =
  | {
      type: 'link';
      href: string;
      label: string;
      title?: string;
      icon: HeaderActionIcon;
    }
  | { type: 'share' }
  | { type: 'whatsapp'; label: string; title?: string };

export interface ThemeCards {
  combo?: ComboCardDesign;
  promotion?: PromotionCardDesign;
  default_product?: CategoryCardMap;
  blocks?: Record<string, CategoryCardMap>;
  categories?: Record<string, CategoryCardMap>;
}

export interface OfferSectionConfig {
  enabled?: boolean;
  title?: string;
  description?: string;
  layout?: 'slider' | 'grid';
  cols_mobile?: 1 | 2;
  cols_desktop?: 1 | 2 | 3 | 4;
  gap?: 'sm' | 'md' | 'lg';
  show_arrows?: boolean;
}

export interface ThemeOffers {
  promotions?: OfferSectionConfig;
  combos?: OfferSectionConfig;
}

/**
 * Ready-to-render page presentation — loaded from `src/data/config/theme.json`
 * (local mode). One source of truth for how a page looks: backgrounds plus
 * the decorative art keyed by menu block. Replace the JSON to customise.
 */
export interface Theme {
  page: {
    background: string;
    header_bg?: string | null;
    header_bg_mobile?: string | null;
    footer_bg?: string | null;
  };
  brand: {
    logo_url: string | null;
  };
  /** Share-sheet copy for `ShareButton` — no brand string lives in code. */
  share: {
    title: string;
    text: string;
    label: string;
    button_title: string;
  };
  /** Action buttons rendered on the right of the brand header. */
  header: {
    layout: {
      logo_position: 'left' | 'center';
      show_name: boolean;
    };
    actions: HeaderAction[];
  };
  menu?: {
    block_order?: string[];
    default_layout?: MenuDefaultLayout;
  };
  cards?: ThemeCards;
  offers?: ThemeOffers;
  blocks?: Record<string, MenuBlockLayoutConfig | DecorationItem[]>;
}

/** One promotional flyer displayed in the delayed flyer modal. */
export interface FlyerItem {
  id: string;
  title: string;
  image: string;
  link?: string | null;
  alt?: string | null;
}

/** Configuration for delayed promotional flyers modal. */
export interface FlyersConfig {
  enabled: boolean;
  delay_seconds: number;
  show_once_per_session?: boolean;
  items: FlyerItem[];
}

/** Opening hours for one weekday (`business_hours.<day>`). */
export interface DaySchedule {
  isOpen: boolean;
  /** `"11:00"` — 24 h `HH:mm`. */
  open: string;
  /** `"22:30"` — 24 h `HH:mm`. */
  close: string;
}

/** ISO weekday keys used by `business_hours` (`mon` … `sun`). */
export type WeekdayKey = 'mon' | 'tue' | 'wed' | 'thu' | 'fri' | 'sat' | 'sun';

/**
 * Weekly schedule keyed by ISO weekday (`mon` … `sun`). A missing day means
 * "no data"; the accessors always guard with `?.` / `??`.
 */
export type BusinessHours = Partial<Record<WeekdayKey, DaySchedule>>;

/**
 * One compressed entry produced by `groupBusinessHours()`: every weekday in
 * `keys` shares `isOpen` + `open` + `close`.
 *
 * `open` / `close` are `null` for a closed group — those days are bucketed on
 * `isOpen` alone, so their times are not meaningful and must not be rendered.
 * `label` is already resolved: a lone day keeps its full name, several days
 * become the abbreviated list.
 */
export interface HoursGroup {
  keys: WeekdayKey[];
  label: string;
  isOpen: boolean;
  open: string | null;
  close: string | null;
}

export type WhatsappContactRole = 'orders' | 'support' | 'general';

/** One selectable WhatsApp contact (`settings.whatsapp.contacts[]`). */
export interface WhatsappContact {
  id?: string;
  label: string;
  /** Calling code without `+` (e.g. `"51"`, `"54"`, `"34"`, `"1"`). */
  country_code?: string;
  /** Local phone number digits (or legacy full E.164 when `country_code` is absent). */
  number: string;
  description?: string | null;
  role?: WhatsappContactRole;
  is_primary?: boolean;
  enabled?: boolean;
  message_template?: string | null;
}

/** `settings.whatsapp` — how the storefront opens WhatsApp. */
export interface WhatsappConfig {
  /** Legacy fallback only — prefer `contacts[]` with `is_primary: true`. */
  number?: string;
  message_template: string | null;
  /** 1 entry → direct link; 2+ entries → every WhatsApp entry point opens the picker. */
  contacts?: WhatsappContact[];
}

/** `settings.geo` — restaurant coordinates. */
export interface Geo {
  lat: number;
  lng: number;
}

/** One delivery zone — picked in the checkout; its `fee` prices the order. */
export interface DeliveryZone {
  id: string;
  name: string;
  fee: number;
}

/**
 * `settings.delivery` — delivery availability and pricing.
 *
 * `fee` is the flat/default fee; `zones` override it per selection (empty
 * array → the flat fee applies to every order).
 * `charge_delivery: false` suppresses the fee line entirely, independent of
 * `fee`, so `fee: 0` means "free delivery" instead of "no delivery".
 */
export interface DeliveryConfig {
  enabled: boolean;
  fee: number;
  zones: DeliveryZone[];
  charge_delivery: boolean;
}

/** `settings.social_media` — profile URLs (`null` when unset). */
export interface SocialMedia {
  tiktok: string | null;
  facebook: string | null;
  instagram: string | null;
  google_maps?: string | null;
}

/** Site-level SEO block shipped by `?json=settings`. */
export interface SiteSeo {
  site_name: string;
  title: string;
  description: string;
  keywords: string[];
  og_image: string | null;
  title_template?: string;
  twitter_card?: string;
  locale?: string;
  canonical_url?: string | null;
  json_ld?: Record<string, unknown>;
}

/**
 * `settings` — the v2 settings payload (`?json=settings` → `data`), flat and
 * typed honestly: booleans are booleans, phones are strings, arrays are arrays.
 */
export interface RestaurantSettings {
  id?: string;
  name: string;
  slug?: string;
  phone: string;
  address: string;
  geo: Geo;
  whatsapp: WhatsappConfig;
  timezone: string;
  currency: string;
  /** UI locale (`"es"`); the v1 adapter defaults it. */
  language: string;
  delivery: DeliveryConfig;
  payment_methods: string[];
  max_order_quantity: number;
  social_media: SocialMedia;
  google_maps?: string | null;
  strict_schedule?: boolean;
  business_hours: BusinessHours;
  tags: unknown[];
  seo: SiteSeo;
}

/** The profile the header and footer render — derived from the settings. */
export interface RestaurantProfile {
  name: string;
  slug?: string;
  phone: string;
  address?: string | null;
  location?: { lat?: number | null; lng?: number | null } | null;
}

/**
 * The full settings payload after `MenuService.getRestaurantInfo()` maps it
 * to the v2 shape. `null` when the request never resolved.
 */
export interface RestaurantInfo {
  data: RestaurantSettings;
}

/** Types of media supported by the gallery. */
export type GalleryItemType = 'image' | 'video' | 'embed';

/** One item in the gallery (image, direct video, or embedded iframe/player). */
export interface GalleryItem {
  id: string;
  title: string;
  category: string;
  type?: GalleryItemType;
  url?: string;
  embed_html?: string;
  poster?: string;
  alt?: string;
  description?: string;
  aspect_ratio?: '16/9' | '9/16' | '1/1' | '4/3' | string;
}

/** Category group of gallery items. */
export interface GalleryCategory {
  id: string;
  name: string;
  description?: string;
  items: GalleryItem[];
}
