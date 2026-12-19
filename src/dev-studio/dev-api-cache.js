import fs from 'node:fs/promises';
import fsSync from 'node:fs';
import path from 'node:path';

const WRITE_DEBOUNCE_MS = 100;

/**
 * Dev-only persistent API snapshot cache stored at `.astro/dev-api-cache.json`.
 * `.astro/` is already gitignored, so cached GAS responses never dirty tracked
 * fixtures in `src/data/api/`. Never loaded during `astro build`.
 *
 * @param {string} projectRoot
 */
export function createDevApiCache(projectRoot) {
  const cacheDir = path.join(projectRoot, '.astro');
  const cacheFile = path.join(cacheDir, 'dev-api-cache.json');

  /** @type {Map<string, any>} */
  const entries = new Map();
  /** @type {string | null} */
  let syncedAt = null;
  let version = 1;
  /** @type {ReturnType<typeof setTimeout> | null} */
  let writeTimer = null;

  // Hydrate synchronously so the very first SSR request after restart hits cache.
  try {
    const raw = fsSync.readFileSync(cacheFile, 'utf8');
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object') {
      syncedAt = typeof parsed.syncedAt === 'string' ? parsed.syncedAt : null;
      if (parsed.entries && typeof parsed.entries === 'object') {
        for (const [k, v] of Object.entries(parsed.entries)) {
          entries.set(k, v);
        }
      }
    }
  } catch {
    // Missing or unreadable cache file starts empty.
  }

  function scheduleWrite() {
    if (writeTimer) clearTimeout(writeTimer);
    const snapshotVersion = version;
    writeTimer = setTimeout(async () => {
      writeTimer = null;
      if (snapshotVersion !== version) return;
      try {
        await fs.mkdir(cacheDir, { recursive: true });
        const tmpFile = `${cacheFile}.tmp`;
        const payload = JSON.stringify({
          syncedAt,
          entries: Object.fromEntries(entries),
        });
        await fs.writeFile(tmpFile, payload, 'utf8');
        await fs.rename(tmpFile, cacheFile);
      } catch (err) {
        console.warn('[dev-api-cache] Failed to write snapshot:', err);
      }
    }, WRITE_DEBOUNCE_MS);
  }

  return {
    get version() {
      return version;
    },

    /** @param {string} key */
    get(key) {
      return entries.has(key) ? entries.get(key) : undefined;
    },

    /**
     * @param {string} key
     * @param {any} value
     */
    set(key, value) {
      entries.set(key, value);
      syncedAt = new Date().toISOString();
      scheduleWrite();
    },

    async clear() {
      if (writeTimer) {
        clearTimeout(writeTimer);
        writeTimer = null;
      }
      entries.clear();
      syncedAt = null;
      version += 1;
      await fs.rm(cacheFile, { force: true });
      await fs.rm(`${cacheFile}.tmp`, { force: true });
    },

    meta() {
      return {
        mode: process.env.PUBLIC_DATA_MODE === 'api' ? 'api' : 'local',
        syncedAt,
        count: entries.size,
        version,
      };
    },
  };
}
