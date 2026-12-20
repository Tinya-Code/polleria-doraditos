import fs from 'node:fs/promises';
import path from 'node:path';
import { createDevApiCache } from './dev-api-cache.js';

const ALLOWED_CONFIGS = new Set(['theme', 'landing', 'enlaces']);
const FIXED_MENU_BLOCKS = [
  'block-1',
  'block-2',
  'block-3',
  'block-4',
  'block-5',
  'block-6',
  'block-7',
];
const ALLOWED_EXTENSIONS = new Set([
  '.webp',
  '.png',
  '.jpg',
  '.jpeg',
  '.svg',
  '.avif',
  '.webm',
  '.mp4',
]);
const VIDEO_EXTENSIONS = new Set(['.webm', '.mp4']);
const MAX_UPLOAD_BYTES = 20 * 1024 * 1024;
const MAX_BODY_BYTES = 30 * 1024 * 1024;

function sendJson(res, status, payload) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(payload));
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        reject(new Error('Payload demasiado grande.'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}'));
      } catch {
        reject(new Error('JSON inválido en la petición.'));
      }
    });
    req.on('error', reject);
  });
}

function sanitizeSegment(input, fallback = '') {
  return (
    String(input ?? '')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9._-]+/g, '-')
      .replace(/^-+|-+$/g, '') || fallback
  );
}

function sanitizeFolder(folder) {
  const cleaned = String(folder ?? '')
    .replace(/\\/g, '/')
    .split('/')
    .map((part) => sanitizeSegment(part))
    .filter((part) => part && part !== '.' && part !== '..');
  return cleaned.join('/');
}

async function scanMediaLibrary(rootDir, currentDir = rootDir, state = { assets: [], folders: [] }) {
  let entries;
  try {
    entries = await fs.readdir(currentDir, { withFileTypes: true });
  } catch {
    return state;
  }

  for (const entry of entries) {
    const full = path.join(currentDir, entry.name);
    if (entry.isDirectory()) {
      const relFolder = path.relative(rootDir, full).replace(/\\/g, '/');
      if (relFolder) state.folders.push(relFolder);
      await scanMediaLibrary(rootDir, full, state);
    } else if (entry.isFile()) {
      const ext = path.extname(entry.name).toLowerCase();
      if (!ALLOWED_EXTENSIONS.has(ext)) continue;
      const rel = path.relative(rootDir, full).replace(/\\/g, '/');
      const folder = path.dirname(rel) === '.' ? '' : path.dirname(rel);
      state.assets.push({
        url: `/images/${rel}`,
        name: entry.name,
        folder,
        kind: VIDEO_EXTENSIONS.has(ext) ? 'video' : 'image',
      });
    }
  }

  if (currentDir === rootDir) {
    state.assets.sort((a, b) => a.url.localeCompare(b.url));
    state.folders.sort((a, b) => a.localeCompare(b));
  }
  return state;
}

async function readJsonFile(filePath, fallback) {
  try {
    const raw = await fs.readFile(filePath, 'utf8');
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

function resolveInside(baseDir, ...segments) {
  const resolvedBase = path.resolve(baseDir);
  const target = path.resolve(resolvedBase, ...segments);
  if (target !== resolvedBase && !target.startsWith(resolvedBase + path.sep)) {
    throw new Error('Ruta fuera del directorio permitido.');
  }
  return target;
}

const COLOR_TOKEN_KEY_RE = /^--color-[a-z0-9-]+$/;
const HEX_COLOR_RE = /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/;

async function readColorTokens(tokensPath) {
  let css = '';
  try {
    css = await fs.readFile(tokensPath, 'utf8');
  } catch {
    return [];
  }
  const themeMatch = css.match(/@theme\s*\{([\s\S]*?)\}/);
  if (!themeMatch) return [];
  const body = themeMatch[1];
  const tokens = [];
  const lineRe = /^\s*(--color-[a-z0-9-]+)\s*:\s*([^;]+);\s*(?:\/\*\s*([\s\S]*?)\s*\*\/)?/gm;
  let m;
  while ((m = lineRe.exec(body)) !== null) {
    tokens.push({
      key: m[1].trim(),
      value: m[2].trim(),
      comment: m[3] ? m[3].trim() : '',
    });
  }
  return tokens;
}

async function writeColorTokens(tokensPath, colorsObj) {
  if (!colorsObj || typeof colorsObj !== 'object' || Array.isArray(colorsObj)) {
    throw new Error('Formato inválido: se esperaba un objeto { colors: { "--color-...": "#..." } }.');
  }
  const entries = Object.entries(colorsObj);
  for (const [key, val] of entries) {
    if (!COLOR_TOKEN_KEY_RE.test(key)) {
      throw new Error(`Token no permitido: "${key}". Solo se pueden editar variables --color-*.`);
    }
    if (typeof val !== 'string' || !HEX_COLOR_RE.test(val.trim())) {
      throw new Error(`Valor hexadecimal inválido para "${key}": "${val}".`);
    }
  }

  const css = await fs.readFile(tokensPath, 'utf8');
  const themeMatch = css.match(/(@theme\s*\{)([\s\S]*?)(\})/);
  if (!themeMatch) {
    throw new Error('No se encontró el bloque @theme { ... } en src/styles/tokens.css.');
  }

  const updates = new Map(entries.map(([k, v]) => [k, v.trim()]));
  const updatedBody = themeMatch[2].replace(
    /^(\s*)(--color-[a-z0-9-]+)(\s*:\s*)([^;]+)(;)/gm,
    (full, indent, key, sep, oldVal, semi) => {
      if (!updates.has(key)) return full;
      return `${indent}${key}${sep}${updates.get(key)}${semi}`;
    },
  );

  const nextCss = css.replace(themeMatch[0], `${themeMatch[1]}${updatedBody}${themeMatch[3]}`);
  await fs.writeFile(tokensPath, nextCss, 'utf8');
  return readColorTokens(tokensPath);
}

function invalidateConfigModules(server, filePaths) {
  for (const filePath of filePaths) {
    const mods = server.moduleGraph.getModulesByFile(path.resolve(filePath));
    if (mods) {
      for (const mod of mods) {
        server.moduleGraph.invalidateModule(mod);
      }
    }
  }
  // Also invalidate any module importing endpoints.js or the JSON via import.meta.glob
  for (const mod of server.moduleGraph.idToModuleMap.values()) {
    const id = mod.id || '';
    if (
      id.includes('/src/storefront/data/endpoints.js') ||
      id.includes('/src/data/config/') ||
      id.includes('/src/pages/')
    ) {
      server.moduleGraph.invalidateModule(mod);
    }
  }
}

/**
 * Dev-only Astro integration that mounts `/_studio` and local write/upload
 * endpoints exclusively during `astro dev` (`command === 'dev'`).
 * Zero routes, zero middleware, and zero bytes are added to `astro build`.
 */
export function devStudio() {
  return {
    name: 'digital-menu-dev-studio',
    hooks: {
      'astro:config:setup'({ command, injectRoute, updateConfig }) {
        if (command !== 'dev') return;

        injectRoute({
          pattern: '/_studio',
          entrypoint: './src/dev-studio/studio-page.astro',
        });

        updateConfig({
          vite: {
            plugins: [
              {
                name: 'digital-menu-dev-studio-api',
                configureServer(server) {
                  const projectRoot = server.config.root || process.cwd();
                  const configDir = path.join(projectRoot, 'src', 'data', 'config');
                  const menuPath = path.join(projectRoot, 'src', 'data', 'api', 'menu.json');
                  const tokensPath = path.join(projectRoot, 'src', 'styles', 'tokens.css');
                  const endpointsPath = path.join(projectRoot, 'src', 'storefront', 'data', 'endpoints.js');
                  const imagesDir = path.join(projectRoot, 'public', 'images');
                  const devApiCache = createDevApiCache(projectRoot);
                  globalThis.__menuDevApiCache = devApiCache;
                  const devDrafts = (globalThis.__menuDevDrafts =
                    globalThis.__menuDevDrafts || {});
                  const draftKey = (name) => `/src/data/config/${name}.json`;
                  const isApiMode = () =>
                    (process.env.PUBLIC_DATA_MODE ?? server.config.env?.PUBLIC_DATA_MODE) === 'api';
                  const cacheMeta = () => ({
                    ...devApiCache.meta(),
                    mode: isApiMode() ? 'api' : 'local',
                  });

                  server.middlewares.use(async (req, res, next) => {
                    const urlObj = new URL(req.url || '/', 'http://localhost');
                    const pathname = urlObj.pathname;

                    if (!pathname.startsWith('/__dev-studio/')) {
                      return next();
                    }

                    try {
                      if (req.method === 'GET' && pathname === '/__dev-studio/state') {
                        const [diskTheme, diskLanding, diskEnlaces, fallbackMenu, media, colors] = await Promise.all([
                          readJsonFile(path.join(configDir, 'theme.json'), { data: {} }),
                          readJsonFile(path.join(configDir, 'landing.json'), { meta: {}, blocks: [] }),
                          readJsonFile(path.join(configDir, 'enlaces.json'), { meta: {}, blocks: [] }),
                          readJsonFile(menuPath, { data: { blocks: [] } }),
                          scanMediaLibrary(imagesDir),
                          readColorTokens(tokensPath),
                        ]);

                        const theme = devDrafts[draftKey('theme')] ?? diskTheme;
                        const landing = devDrafts[draftKey('landing')] ?? diskLanding;
                        const enlaces = devDrafts[draftKey('enlaces')] ?? diskEnlaces;

                        let rawBlocks = Array.isArray(fallbackMenu?.data?.blocks)
                          ? fallbackMenu.data.blocks
                          : [];
                        try {
                          const menuSvc = await server.ssrLoadModule(
                            '/src/storefront/services/menu.service.js',
                          );
                          const liveMenu = await menuSvc.getMenu();
                          if (Array.isArray(liveMenu?.blocks) && liveMenu.blocks.length > 0) {
                            rawBlocks = liveMenu.blocks;
                          }
                        } catch {
                          // Fall back to local src/data/api/menu.json if remote API fails.
                        }

                        const byId = new Map(
                          rawBlocks.map((b) => [
                            b.id,
                            (b.categories ?? []).map((c) => ({
                              id: String(c.id || ''),
                              name: String(c.name || c.id || ''),
                            })),
                          ]),
                        );
                        const menuBlocks = FIXED_MENU_BLOCKS.map((id) => ({
                          id,
                          categories: byId.get(id) ?? [],
                        }));

                        const schemasMod = await server.ssrLoadModule(
                          '/src/storefront/schemas/index.ts',
                        );
                        const cardCatalog = {
                          combo: [...(schemasMod.COMBO_CARD_DESIGNS ?? [])],
                          promotion: [...(schemasMod.PROMOTION_CARD_DESIGNS ?? [])],
                          product: [...(schemasMod.PRODUCT_CARD_DESIGNS ?? [])],
                          productStates: [...(schemasMod.PRODUCT_CARD_STATES ?? [])],
                        };

                        return sendJson(res, 200, {
                          theme,
                          landing,
                          enlaces,
                          tokens: { colors },
                          dirty: {
                            theme: Object.prototype.hasOwnProperty.call(devDrafts, draftKey('theme')),
                            landing: Object.prototype.hasOwnProperty.call(devDrafts, draftKey('landing')),
                            enlaces: Object.prototype.hasOwnProperty.call(devDrafts, draftKey('enlaces')),
                          },
                          apiCache: cacheMeta(),
                          menuBlocks,
                          cardCatalog,
                          assets: media.assets,
                          folders: media.folders,
                        });
                      }

                      if (req.method === 'POST' && pathname === '/__dev-studio/tokens') {
                        const body = await readBody(req);
                        let colors;
                        try {
                          colors = await writeColorTokens(tokensPath, body?.colors);
                        } catch (err) {
                          return sendJson(res, 400, {
                            ok: false,
                            error: err instanceof Error ? err.message : String(err),
                          });
                        }
                        invalidateConfigModules(server, [tokensPath]);
                        return sendJson(res, 200, {
                          ok: true,
                          file: 'src/styles/tokens.css',
                          colors,
                        });
                      }

                      const draftResetMatch = pathname.match(/^\/__dev-studio\/draft\/([a-z]+)\/reset$/);
                      if (req.method === 'POST' && draftResetMatch) {
                        const name = draftResetMatch[1];
                        if (!ALLOWED_CONFIGS.has(name)) {
                          return sendJson(res, 404, {
                            ok: false,
                            error: `Config desconocida: ${name}`,
                          });
                        }
                        delete devDrafts[draftKey(name)];
                        const fallbacks = {
                          theme: { data: {} },
                          landing: { meta: {}, blocks: [] },
                          enlaces: { meta: {}, blocks: [] },
                        };
                        const savedJson = await readJsonFile(
                          path.join(configDir, `${name}.json`),
                          fallbacks[name],
                        );
                        return sendJson(res, 200, { ok: true, data: savedJson });
                      }

                      const draftMatch = pathname.match(/^\/__dev-studio\/draft\/([a-z]+)$/);
                      if (req.method === 'POST' && draftMatch) {
                        const name = draftMatch[1];
                        if (!ALLOWED_CONFIGS.has(name)) {
                          return sendJson(res, 404, {
                            ok: false,
                            error: `Config desconocida: ${name}`,
                          });
                        }

                        const body = await readBody(req);
                        const schemasMod = await server.ssrLoadModule(
                          '/src/storefront/schemas/index.ts',
                        );
                        const schemaMap = {
                          theme: schemasMod.themeFileSchema,
                          landing: schemasMod.landingFileSchema,
                          enlaces: schemasMod.enlacesFileSchema,
                        };
                        const schema = schemaMap[name];
                        const result = schema.safeParse(body);

                        if (!result.success) {
                          const issues = result.error.issues.map(
                            (issue) => `${issue.path.join('.') || '(root)'}: ${issue.message}`,
                          );
                          return sendJson(res, 400, {
                            ok: false,
                            error: 'El borrador no cumple el esquema Zod.',
                            issues,
                          });
                        }

                        devDrafts[draftKey(name)] = result.data;
                        return sendJson(res, 200, { ok: true });
                      }

                      if (req.method === 'POST' && pathname === '/__dev-studio/sync-api') {
                        await devApiCache.clear();
                        if (isApiMode()) {
                          const services = await server.ssrLoadModule(
                            '/src/storefront/services/index.js',
                          );
                          await services.loadStorefront();
                        }
                        return sendJson(res, 200, { ok: true, apiCache: cacheMeta() });
                      }

                      const configMatch = pathname.match(/^\/__dev-studio\/config\/([a-z]+)$/);
                      if (req.method === 'POST' && configMatch) {
                        const name = configMatch[1];
                        if (!ALLOWED_CONFIGS.has(name)) {
                          return sendJson(res, 404, {
                            ok: false,
                            error: `Config desconocida: ${name}`,
                          });
                        }

                        const body = await readBody(req);
                        const schemasMod = await server.ssrLoadModule(
                          '/src/storefront/schemas/index.ts',
                        );
                        const schemaMap = {
                          theme: schemasMod.themeFileSchema,
                          landing: schemasMod.landingFileSchema,
                          enlaces: schemasMod.enlacesFileSchema,
                        };
                        const schema = schemaMap[name];
                        const result = schema.safeParse(body);

                        if (!result.success) {
                          const issues = result.error.issues.map(
                            (issue) => `${issue.path.join('.') || '(root)'}: ${issue.message}`,
                          );
                          return sendJson(res, 400, {
                            ok: false,
                            error: 'El JSON no cumple el esquema Zod.',
                            issues,
                          });
                        }

                        const target = resolveInside(configDir, `${name}.json`);
                        await fs.mkdir(path.dirname(target), { recursive: true });
                        await fs.writeFile(
                          target,
                          JSON.stringify(result.data, null, 2) + '\n',
                          'utf8',
                        );
                        delete devDrafts[draftKey(name)];
                        invalidateConfigModules(server, [target, endpointsPath]);

                        return sendJson(res, 200, {
                          ok: true,
                          file: `src/data/config/${name}.json`,
                        });
                      }

                      if (req.method === 'POST' && pathname === '/__dev-studio/mkdir') {
                        const body = await readBody(req);
                        const safeFolder = sanitizeFolder(body?.folder);
                        if (!safeFolder) {
                          return sendJson(res, 400, {
                            ok: false,
                            error: 'Ingresá un nombre de carpeta válido.',
                          });
                        }
                        const targetDir = resolveInside(imagesDir, safeFolder);
                        await fs.mkdir(targetDir, { recursive: true });
                        const media = await scanMediaLibrary(imagesDir);
                        return sendJson(res, 200, {
                          ok: true,
                          folder: safeFolder,
                          folders: media.folders,
                        });
                      }

                      if (req.method === 'POST' && pathname === '/__dev-studio/upload') {
                        const body = await readBody(req);
                        const rawName = String(body?.filename ?? '');
                        const ext = path.extname(rawName).toLowerCase();
                        if (!ALLOWED_EXTENSIONS.has(ext)) {
                          return sendJson(res, 400, {
                            ok: false,
                            error: `Extensión no permitida: ${ext || '(vacía)'}`,
                          });
                        }

                        const base64 = String(body?.dataBase64 ?? '').replace(
                          /^data:[^;]+;base64,/,
                          '',
                        );
                        if (!base64) {
                          return sendJson(res, 400, { ok: false, error: 'Archivo vacío.' });
                        }

                        const buffer = Buffer.from(base64, 'base64');
                        if (buffer.length > MAX_UPLOAD_BYTES) {
                          return sendJson(res, 400, {
                            ok: false,
                            error: 'El archivo supera el límite de 20 MB.',
                          });
                        }

                        const stem = sanitizeSegment(path.basename(rawName, ext), 'asset');
                        const safeFilename = `${stem}${ext}`;
                        const safeFolder = sanitizeFolder(body?.folder ?? '');
                        const targetDir = safeFolder
                          ? resolveInside(imagesDir, safeFolder)
                          : resolveInside(imagesDir);
                        const targetFile = resolveInside(targetDir, safeFilename);

                        await fs.mkdir(targetDir, { recursive: true });
                        await fs.writeFile(targetFile, buffer);

                        const rel = path.relative(imagesDir, targetFile).replace(/\\/g, '/');
                        const media = await scanMediaLibrary(imagesDir);
                        return sendJson(res, 200, {
                          ok: true,
                          url: `/images/${rel}`,
                          kind: VIDEO_EXTENSIONS.has(ext) ? 'video' : 'image',
                          folder: safeFolder,
                          name: safeFilename,
                          assets: media.assets,
                          folders: media.folders,
                        });
                      }

                      if (req.method === 'POST' && pathname === '/__dev-studio/delete-asset') {
                        const body = await readBody(req);
                        const rawUrl = String(body?.url ?? '');
                        if (!rawUrl.startsWith('/images/')) {
                          return sendJson(res, 400, {
                            ok: false,
                            error: 'Sólo se pueden eliminar archivos dentro de /images/.',
                          });
                        }
                        const rel = rawUrl.slice('/images/'.length);
                        const targetFile = resolveInside(imagesDir, rel);
                        await fs.unlink(targetFile);
                        const media = await scanMediaLibrary(imagesDir);
                        return sendJson(res, 200, {
                          ok: true,
                          assets: media.assets,
                          folders: media.folders,
                        });
                      }

                      return sendJson(res, 404, { ok: false, error: 'Ruta no encontrada.' });
                    } catch (err) {
                      return sendJson(res, 500, {
                        ok: false,
                        error: err instanceof Error ? err.message : String(err),
                      });
                    }
                  });
                },
              },
            ],
          },
        });
      },
    },
  };
}
