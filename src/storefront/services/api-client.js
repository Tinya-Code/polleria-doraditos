/**
 * Typed transport failure so API mode can fail the build loudly (preventing
 * Vercel from overwriting production with empty fallback content) while local
 * mode can still fall back gracefully on missing fixtures.
 */
export class ApiTransportError extends Error {
  /**
   * @param {string} message
   * @param {{ status?: number | null, url?: string, cause?: unknown }} [meta]
   */
  constructor(message, { status = null, url = '', cause } = {}) {
    super(message, cause !== undefined ? { cause } : undefined);
    this.name = 'ApiTransportError';
    this.isApiTransportError = true;
    this.status = status;
    this.url = url;
  }
}

/**
 * True when an error came from remote transport / GAS gateway failure rather
 * than a local missing file or Zod schema violation.
 * @param {unknown} err
 * @returns {err is ApiTransportError}
 */
export function isApiTransportError(err) {
  return Boolean(err && typeof err === 'object' && /** @type {any} */ (err).isApiTransportError === true);
}

/** @param {number} ms */
function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * ApiClient — a pure HTTP builder: query-string builder + response cache +
 * request execution. It carries no endpoint configuration; the shared,
 * menu-API-pointed instance lives in `./api.js`.
 *
 * The builder is immutable: `with()` returns a NEW ApiClient, so calls can
 * be chained without mutating the shared client:
 *
 * ```js
 * const data = await api.with('json', 'menu').get();
 * const url  = api.with('json', 'price-range').with('lang', 'es').build();
 * ```
 *
 * GET responses are memoised per built URL (the equivalent of the old
 * `shareReplay(1)`), which makes several components share one request.
 */
export class ApiClient {
  /** @type {string} */
  #baseUrl;

  /** @type {URLSearchParams} */
  #params;

  /** @type {Record<string, string>} */
  #headers;

  /** Shared across clones so the cache survives a chained call. */
  #store;

  /** @type {number} */
  #timeoutMs;

  /** @type {number} */
  #retries;

  /** @type {number} */
  #retryDelayMs;

  /** @type {number | null} */
  #lastDevCacheVersion = null;

  /**
   * @param {string} baseUrl
   * @param {{
   *   params?: URLSearchParams | Record<string, string>,
   *   headers?: Record<string, string>,
   *   cache?: boolean,
   *   store?: { enabled: boolean, entries: Map<string, Promise<any>> },
   *   timeoutMs?: number,
   *   retries?: number,
   *   retryDelayMs?: number,
   * }} [options]
   */
  constructor(
    baseUrl,
    { params = {}, headers = {}, cache = true, store, timeoutMs = 25000, retries = 2, retryDelayMs = 500 } = {},
  ) {
    this.#baseUrl = String(baseUrl ?? '').trim().replace(/\?+$/, '');
    this.#params = params instanceof URLSearchParams ? new URLSearchParams(params) : new URLSearchParams(params);
    this.#headers = { ...headers };
    this.#store = store ?? { enabled: cache, entries: new Map() };
    this.#timeoutMs = timeoutMs;
    this.#retries = retries;
    this.#retryDelayMs = retryDelayMs;
  }

  /**
   * Clone this client carrying its params, headers and cache.
   * @param {URLSearchParams} params
   * @param {Record<string, string>} headers
   * @returns {ApiClient}
   */
  #clone(params, headers) {
    return new ApiClient(this.#baseUrl, {
      params,
      headers,
      store: this.#store,
      timeoutMs: this.#timeoutMs,
      retries: this.#retries,
      retryDelayMs: this.#retryDelayMs,
    });
  }

  /**
   * Append (or replace) a query parameter.
   * Passing `null`/`undefined` removes it.
   * @param {string} key
   * @param {string | number | null | undefined} value
   * @returns {ApiClient}
   */
  with(key, value) {
    const params = new URLSearchParams(this.#params);

    if (value === null || value === undefined || value === '') {
      params.delete(key);
    } else {
      params.set(key, String(value));
    }

    return this.#clone(params, this.#headers);
  }

  /**
   * Resolve the final URL.
   * @returns {string}
   */
  build() {
    const query = this.#params.toString();
    if (!query) return this.#baseUrl;

    return `${this.#baseUrl}${this.#baseUrl.includes('?') ? '&' : '?'}${query}`;
  }

  /**
   * Validate base URL before dispatching remote requests.
   */
  #assertConfiguredUrl() {
    if (!this.#baseUrl || this.#baseUrl.includes('REPLACE_WITH_DEPLOYMENT_ID')) {
      throw new ApiTransportError(
        '[ApiClient] PUBLIC_API_URL is not configured. Set PUBLIC_API_URL to your deployed Google Apps Script Web App /exec URL.',
        { url: this.#baseUrl },
      );
    }
  }

  /**
   * Perform the request with timeout, redirect following, retries, and strict JSON checks.
   * @param {RequestInit} [init]
   * @param {{ expectJson?: boolean }} [options]
   * @returns {Promise<any>}
   */
  async #request(init = {}, { expectJson = false } = {}) {
    this.#assertConfiguredUrl();
    const url = this.build();
    const headers = { ...this.#headers, ...(init.headers ?? {}) };

    let lastError = null;

    for (let attempt = 0; attempt <= this.#retries; attempt++) {
      try {
        const response = await fetch(url, {
          ...init,
          headers,
          redirect: 'follow',
          signal: init.signal ?? AbortSignal.timeout(this.#timeoutMs),
        });

        if (!response.ok) {
          const retryable = response.status === 429 || response.status >= 500;
          const err = new ApiTransportError(
            `[ApiClient] HTTP ${response.status} ${response.statusText} → ${url}`,
            { status: response.status, url },
          );
          if (retryable && attempt < this.#retries) {
            lastError = err;
            await sleep(this.#retryDelayMs * (attempt + 1));
            continue;
          }
          throw err;
        }

        const contentType = response.headers.get('content-type') ?? '';
        const text = await response.text();
        try {
          return JSON.parse(text);
        } catch (parseErr) {
          if (expectJson || contentType.includes('application/json')) {
            const snippet = text.replace(/\s+/g, ' ').trim().slice(0, 140);
            throw new ApiTransportError(
              `[ApiClient] Expected JSON from GAS endpoint (${contentType || 'unknown content-type'}) at ${url} — check that Web App access is "Anyone" and the /exec URL is valid. Response starts with: ${snippet}`,
              { status: response.status, url, cause: parseErr },
            );
          }
          return text;
        }
      } catch (error) {
        if (isApiTransportError(error)) {
          throw error;
        }
        const callerAborted = Boolean(init.signal?.aborted);
        const retryableNetwork = !callerAborted && attempt < this.#retries;
        lastError = new ApiTransportError(
          `[ApiClient] Request failed → ${url}: ${error instanceof Error ? error.message : String(error)}`,
          { url, cause: error },
        );
        if (retryableNetwork) {
          await sleep(this.#retryDelayMs * (attempt + 1));
          continue;
        }
        throw lastError;
      }
    }

    throw lastError ?? new ApiTransportError(`[ApiClient] Request failed → ${url}`, { url });
  }

  /**
   * Access the optional dev-only snapshot cache registered by `devStudio()`.
   * Production builds never set `globalThis.__menuDevApiCache`.
   */
  #getDevCache() {
    const devCache =
      typeof globalThis !== 'undefined' ? globalThis.__menuDevApiCache ?? null : null;
    if (devCache && devCache.version !== this.#lastDevCacheVersion) {
      this.#store.entries.clear();
      this.#lastDevCacheVersion = devCache.version;
    }
    return devCache;
  }

  /**
   * GET the built URL. Repeated calls for the same URL share one request.
   * @returns {Promise<any>}
   */
  get() {
    const url = this.build();
    const devCache = this.#getDevCache();

    if (devCache) {
      const snapshot = devCache.get(url);
      if (snapshot !== undefined) return Promise.resolve(snapshot);
    }

    if (!this.#store.enabled) {
      return this.#request({}, { expectJson: true }).then((res) => {
        if (devCache) devCache.set(url, res);
        return res;
      });
    }

    const cached = this.#store.entries.get(url);
    if (cached) return cached;

    const pending = this.#request({}, { expectJson: true })
      .then((res) => {
        if (devCache) devCache.set(url, res);
        return res;
      })
      .catch((error) => {
        // Never cache a failure: the next caller should be able to retry.
        this.#store.entries.delete(url);
        throw error;
      });

    this.#store.entries.set(url, pending);
    return pending;
  }

  /**
   * POST a JSON body to the built URL.
   * @param {unknown} body
   * @returns {Promise<any>}
   */
  post(body) {
    return this.#request(
      {
        method: 'POST',
        body: JSON.stringify(body),
        headers: { 'content-type': 'application/json', ...this.#headers },
      },
      { expectJson: true },
    );
  }

  /**
   * Call a @tinya-code/gas-admin endpoint using the { token, method, path, payload }
   * text/plain envelope (avoids CORS preflight in Apps Script).
   * @param {string} path
   * @param {Record<string, unknown>} [payload]
   * @returns {Promise<any>}
   */
  gasGet(path, payload = {}) {
    const baseUrl = this.build();
    const body = JSON.stringify({ token: null, method: 'GET', path, payload });
    const cacheKey = `${baseUrl}::GET::${path}::${JSON.stringify(payload)}`;
    const devCache = this.#getDevCache();

    if (devCache) {
      const snapshot = devCache.get(cacheKey);
      if (snapshot !== undefined) return Promise.resolve(snapshot);
    }

    const execute = async () => {
      const result = await this.#request(
        {
          method: 'POST',
          body,
          headers: { 'content-type': 'text/plain;charset=utf-8', ...this.#headers },
        },
        { expectJson: true },
      );
      if (result && typeof result === 'object' && result.error) {
        const msg = result.error.message || `GAS error ${result.error.status || ''}`;
        throw new ApiTransportError(
          `[ApiClient] ${msg} (status ${result.error.status ?? 'unknown'}) → ${path}`,
          { status: result.error.status ?? null, url: baseUrl },
        );
      }
      if (devCache) devCache.set(cacheKey, result);
      return result;
    };

    if (!this.#store.enabled) {
      return execute();
    }

    const cached = this.#store.entries.get(cacheKey);
    if (cached) return cached;

    const pending = execute().catch((error) => {
      this.#store.entries.delete(cacheKey);
      throw error;
    });

    this.#store.entries.set(cacheKey, pending);
    return pending;
  }
}
