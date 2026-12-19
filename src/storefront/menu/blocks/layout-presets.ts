import type {
  DecorationItem,
  MenuBlockLayoutConfig,
  MenuDefaultLayout,
  MenuLayoutPreset,
} from '../../types/menu';

/** Fixed ordered list of the 7 menu block slots rendered on `/menu`. */
export const MENU_BLOCK_IDS = [
  'block-1',
  'block-2',
  'block-3',
  'block-4',
  'block-5',
  'block-6',
  'block-7',
] as const;

interface PresetClasses {
  outer: string;
  section: string;
  decor: string;
}

/**
 * Static Tailwind v4 class dictionaries. Every class name is written as a
 * full literal so Tailwind's scanner keeps them in the generated CSS bundle.
 */
export const LAYOUT_PRESETS: Record<MenuLayoutPreset, PresetClasses> = {
  full: {
    outer: 'grid-cols-1 items-start',
    section: 'w-full',
    decor: '',
  },
  'decor-left': {
    outer: 'grid-cols-1 md:grid-cols-12 gap-x-10 gap-y-12 items-start',
    section: 'col-span-1 md:col-span-8',
    decor: 'relative hidden md:block md:col-span-4 h-full',
  },
  'decor-right': {
    outer: 'grid-cols-1 md:grid-cols-12 gap-x-10 gap-y-12 items-start',
    section: 'col-span-1 md:col-span-8',
    decor: 'relative hidden md:block md:col-span-4 h-full',
  },
  'decor-right-wide': {
    outer: 'grid-cols-1 md:grid-cols-12 gap-x-10 gap-y-12 items-start',
    section: 'col-span-1 md:col-span-9',
    decor: 'relative hidden md:block md:col-span-3 h-full',
  },
  centered: {
    outer: 'grid-cols-1 md:grid-cols-12 gap-x-10 gap-y-12 items-start',
    section: 'col-span-1 md:col-span-10 md:col-start-2',
    decor: '',
  },
  'split-extra': {
    outer: 'grid-cols-1 md:grid-cols-2 gap-x-12 gap-y-16 items-start',
    section: 'w-full',
    decor: 'relative hidden md:block h-full',
  },
};

export const MOBILE_COLS: Record<1 | 2, string> = {
  1: 'grid-cols-1',
  2: 'grid-cols-2',
};

export const DESKTOP_COLS: Record<1 | 2 | 3 | 4 | 5, string> = {
  1: 'md:grid-cols-1',
  2: 'md:grid-cols-2',
  3: 'md:grid-cols-3',
  4: 'md:grid-cols-4',
  5: 'sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5',
};

export const CARD_GAPS: Record<'sm' | 'md' | 'lg', string> = {
  sm: 'gap-4',
  md: 'gap-6 md:gap-8',
  lg: 'gap-8 md:gap-10',
};

export interface ResolvedBlockLayout {
  preset: MenuLayoutPreset;
  outerClass: string;
  categorySectionClass: string;
  cardsClass: string;
  decorContainerClass: string;
  decorations: DecorationItem[];
}

function isLegacyDecorationsArray(
  entry?: MenuBlockLayoutConfig | DecorationItem[],
): entry is DecorationItem[] {
  return Array.isArray(entry);
}

/**
 * Resolves a block entry from `theme.blocks[blockId]` (either the new preset
 * object or legacy decoration array) against `theme.menu.default_layout`.
 */
export function resolveBlockLayout(
  entry?: MenuBlockLayoutConfig | DecorationItem[],
  defaultLayout?: MenuDefaultLayout,
): ResolvedBlockLayout {
  const isLegacy = isLegacyDecorationsArray(entry);
  const config: MenuBlockLayoutConfig = isLegacy ? {} : (entry ?? {});
  const decorations: DecorationItem[] = isLegacy ? entry : (config.decorations ?? []);

  const preset: MenuLayoutPreset =
    config.preset ?? defaultLayout?.preset ?? 'full';
  const presetClasses = LAYOUT_PRESETS[preset] ?? LAYOUT_PRESETS.full;

  const mobileCols = config.cols_mobile ?? defaultLayout?.cols_mobile ?? 2;
  const desktopCols = config.cols_desktop ?? defaultLayout?.cols_desktop ?? 4;
  const gap = config.gap ?? defaultLayout?.gap ?? 'md';

  const cardsClass = [
    MOBILE_COLS[mobileCols] ?? MOBILE_COLS[2],
    DESKTOP_COLS[desktopCols] ?? DESKTOP_COLS[4],
    CARD_GAPS[gap] ?? CARD_GAPS.md,
  ].join(' ');

  return {
    preset,
    outerClass: presetClasses.outer,
    categorySectionClass: presetClasses.section,
    cardsClass,
    decorContainerClass: presetClasses.decor,
    decorations,
  };
}

function compareBlockIds(a: string, b: string): number {
  return a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' });
}

/**
 * Always returns the 7 fixed menu blocks (`block-1` … `block-7`) in order,
 * followed by any extra unknown block ID present in `menuBlocks` so no
 * category from the API ever disappears silently.
 */
export function resolveOrderedBlockIds(
  menuBlocks: Array<{ id?: string }> = [],
): string[] {
  const fixed: string[] = [...MENU_BLOCK_IDS];
  const seen = new Set<string>(fixed);
  const extras = Array.from(
    new Set(menuBlocks.map((b) => b?.id).filter((id): id is string => Boolean(id))),
  )
    .filter((id) => !seen.has(id))
    .sort(compareBlockIds);

  return [...fixed, ...extras];
}
