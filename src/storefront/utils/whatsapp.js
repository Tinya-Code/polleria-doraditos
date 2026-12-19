/**
 * WhatsApp — link builder for the wa.me deep links used by the storefront.
 *
 * Pure functions only: nothing here touches the DOM until `open()` is called,
 * so the class is safe to import in server-rendered code.
 */
import { entryLabel } from './entry-label.js';

export class WhatsApp {
  /**
   * Default calling code prefix (empty so no country is hardcoded globally).
   * Always prefer explicit `contact.country_code` from `settings.whatsapp.contacts`.
   * @type {string}
   */
  static COUNTRY_CODE = '';

  /**
   * Strip everything that is not a digit from a phone number or calling code.
   * @param {string | number} phone
   * @returns {string}
   */
  static digits(phone) {
    return String(phone ?? '').replace(/\D+/g, '');
  }

  /**
   * Normalize a phone number + optional country calling code into E.164 digits
   * (no `+`, ready for `https://wa.me/<digits>`).
   * - If `number` already starts with `+`, its own digits are trusted as E.164.
   * - Otherwise, `countryCode` is prepended when provided and not already prefixed.
   * @param {string | number} number
   * @param {string | number} [countryCode]
   * @returns {string}
   */
  static e164Digits(number, countryCode = WhatsApp.COUNTRY_CODE) {
    const raw = String(number ?? '').trim();
    const numDigits = WhatsApp.digits(raw);
    if (!numDigits) return '';
    if (raw.startsWith('+')) return numDigits;

    const ccDigits = WhatsApp.digits(countryCode);
    if (!ccDigits) return numDigits;
    return numDigits.startsWith(ccDigits) ? numDigits : `${ccDigits}${numDigits}`;
  }

  /**
   * Human-readable international phone string (e.g. `"+51 919750931"`).
   * @param {string | number} number
   * @param {string | number} [countryCode]
   * @returns {string}
   */
  static formatDisplay(number, countryCode = '') {
    const raw = String(number ?? '').trim();
    const ccDigits = WhatsApp.digits(countryCode);
    const numDigits = WhatsApp.digits(raw);
    if (!numDigits) return '';
    if (ccDigits && !raw.startsWith('+')) return `+${ccDigits} ${numDigits}`;
    return raw.startsWith('+') ? raw : `+${numDigits}`;
  }

  /**
   * Normalize one contact record from `settings.whatsapp.contacts[]`.
   * @param {any} raw
   * @param {string | null} [defaultTemplate]
   */
  static normalizeContact(raw, defaultTemplate = '') {
    const country_code = WhatsApp.digits(raw?.country_code ?? '');
    const number = String(raw?.number ?? '').trim();
    const e164Digits = WhatsApp.e164Digits(number, country_code);
    const displayNumber = WhatsApp.formatDisplay(number, country_code);
    return {
      id: raw?.id || (e164Digits ? `wa-${e164Digits}` : 'wa-contact'),
      label: String(raw?.label ?? 'WhatsApp'),
      country_code,
      number,
      e164Digits,
      displayNumber,
      description: raw?.description ?? null,
      role: raw?.role ?? 'general',
      is_primary: raw?.is_primary === true,
      enabled: raw?.enabled !== false,
      message_template: raw?.message_template ?? defaultTemplate ?? '',
    };
  }

  /**
   * Return normalized, enabled WhatsApp contacts from `settings`.
   * Falls back to legacy `settings.whatsapp.number` / `settings.phone` only when
   * `contacts` is absent or empty.
   * @param {any} settings
   * @param {{ role?: 'orders' | 'support' | 'general' }} [options]
   */
  static getContacts(settings, { role } = {}) {
    const whatsapp = settings?.whatsapp ?? {};
    const defaultTemplate = whatsapp.message_template ?? '';
    const rawContacts = Array.isArray(whatsapp.contacts) ? whatsapp.contacts : [];

    let list = rawContacts
      .map((c) => WhatsApp.normalizeContact(c, defaultTemplate))
      .filter((c) => c.enabled && Boolean(c.e164Digits));

    if (list.length === 0) {
      const legacyNumber = whatsapp.number || settings?.phone || '';
      if (legacyNumber) {
        const fallback = WhatsApp.normalizeContact(
          {
            id: 'default',
            label: 'WhatsApp',
            country_code: '',
            number: legacyNumber,
            role: 'general',
            is_primary: true,
            enabled: true,
          },
          defaultTemplate,
        );
        if (fallback.e164Digits) list = [fallback];
      }
    }

    if (role) {
      const matched = list.filter((c) => c.role === role || c.role === 'general');
      if (matched.length > 0) return matched;
    }

    return list;
  }

  /**
   * Pick the primary enabled WhatsApp contact (matching `role` when possible).
   * @param {any} settings
   * @param {{ role?: 'orders' | 'support' | 'general' }} [options]
   */
  static getPrimaryContact(settings, options = {}) {
    const list = WhatsApp.getContacts(settings, options);
    if (list.length === 0) return null;
    if (options.role) {
      const rolePrimary = list.find((c) => c.role === options.role && c.is_primary);
      if (rolePrimary) return rolePrimary;
    }
    return list.find((c) => c.is_primary) ?? list[0];
  }

  /**
   * Build a wa.me URL for a normalized contact object.
   * @param {{ e164Digits?: string; number?: string; country_code?: string; message_template?: string | null } | null} contact
   * @param {string | null} [message]
   * @returns {string}
   */
  static linkForContact(contact, message = null) {
    if (!contact) return '';
    const digits = contact.e164Digits || WhatsApp.e164Digits(contact.number, contact.country_code);
    if (!digits) return '';
    const text = message ?? contact.message_template ?? '';
    const base = `https://wa.me/${digits}`;
    return text ? `${base}?text=${encodeURIComponent(text)}` : base;
  }

  /**
   * Build a wa.me URL.
   *
   * @param {string} phone        Number (local with `countryCode`, or full E.164 with `+`).
   * @param {string} message      Plain text; it is URL encoded automatically.
   * @param {{ countryCode?: string }} [options]
   * @returns {string}
   */
  static link(phone, message, { countryCode = WhatsApp.COUNTRY_CODE } = {}) {
    const digits = WhatsApp.e164Digits(phone, countryCode);
    if (!digits) return '';

    const base = `https://wa.me/${digits}`;
    if (!message) return base;

    return `${base}?text=${encodeURIComponent(message)}`;
  }

  /**
   * Open `url` in a new tab, detecting a refused popup instead of hiding it.
   *
   * The `noopener` feature makes `window.open` return `null` even on success,
   * which makes popup blocking impossible to see — and a blocked tab then
   * looks like a dead button to the customer. So: open WITHOUT `noopener`,
   * sever the opener right after (same isolation, but the result stays
   * observable), and when the browser or an ad-blocker refuses the tab,
   * fall back to navigating THIS tab — the customer still lands on WhatsApp
   * with the order message ready.
   *
   * @param {string} url
   * @returns {boolean} `true` when a new tab was opened
   */
  static openTab(url) {
    if (!url || typeof window === 'undefined') return false;

    const opened = window.open(url, '_blank');
    if (opened) {
      opened.opener = null;
      return true;
    }

    console.warn('[wa] popup blocked — falling back to same-tab navigation:', url.slice(0, 120));
    window.location.assign(url);
    return false;
  }

  /**
   * Open a conversation in a new tab. No-op during server rendering.
   * @param {string} phone
   * @param {string} message
   * @param {{ countryCode?: string, target?: string }} [options]
   * @returns {string} the generated URL
   */
  static open(phone, message, { countryCode = WhatsApp.COUNTRY_CODE, target = '_blank' } = {}) {
    const url = WhatsApp.link(phone, message, { countryCode });

    if (url && typeof window !== 'undefined') {
      WhatsApp.openTab(url);
    }

    return url;
  }
}

/**
 * OrderMessage — fluent builder for the order text sent through WhatsApp.
 *
 * Every method returns `this`, so the message is assembled by concatenating
 * calls in the exact order the sections should appear:
 *
 * ```js
 * const message = new OrderMessage({ template: settings.message_template })
 *   .withItems(cart.items.get())
 *   .withTotals({ subtotal, deliveryFee, total, deliveryEnabled })
 *   .withCustomer({ name, address, paymentMethod })
 *   .build();
 *
 * WhatsApp.open(phone, message); // country code applied by the builder
 * ```
 */
export class OrderMessage {
  /**
   * Payment method → label shown in the message and the checkout UI.
   * Covers the four canonical ids plus the raw ids the API actually sends
   * (`efectivo`, `tarjeta`), so neither surface ever ships a lowercase word.
   */
  static PAYMENT_LABELS = {
    cash: 'Efectivo',
    efectivo: 'Efectivo',
    card: 'Tarjeta',
    tarjeta: 'Tarjeta',
    yape: 'Yape',
    plin: 'Plin',
  };

  #template;
  #items = [];
  #totals = null;
  #customer = null;
  #note = '';
  #location = '';
  #deliveryEnabled = true;

  /**
   * @param {{ template?: string, deliveryEnabled?: boolean }} [options]
   */
  constructor({ template = 'Hola, me gustaría ordenar:', deliveryEnabled = true } = {}) {
    this.#template = template;
    this.#deliveryEnabled = deliveryEnabled;
  }

  /**
   * Replace the opening line.
   * @param {string} template
   * @returns {this}
   */
  withTemplate(template) {
    this.#template = template;
    return this;
  }

  /**
   * @param {Array<{ quantity: number, name: string, price: number }>} items
   * @returns {this}
   */
  withItems(items) {
    this.#items = Array.isArray(items) ? items : [];
    return this;
  }

  /**
   * @param {{ subtotal: number, deliveryFee?: number, total: number, deliveryEnabled?: boolean }} totals
   * @returns {this}
   */
  withTotals({ subtotal, deliveryFee = 0, total, deliveryEnabled = this.#deliveryEnabled }) {
    this.#totals = { subtotal, deliveryFee, total };
    this.#deliveryEnabled = deliveryEnabled;
    return this;
  }

  /**
   * When `address` is empty the order is flagged as store pickup.
   * `zone` (the picked delivery zone name) renders a `Zona:` line only for
   * delivery orders that actually chose one — empty keeps the output as-is.
   * @param {{ name: string, address?: string | null, paymentMethod?: string, zone?: string }} customer
   * @returns {this}
   */
  withCustomer({ name, address = '', paymentMethod = '', zone = '' }) {
    this.#customer = { name, address, paymentMethod, zone };
    return this;
  }

  /**
   * Optional free-text order instructions. Empty/blank emits nothing, so the
   * default state stays byte-identical (rendered in `build()` as N3).
   * @param {string} note
   * @returns {this}
   */
  withNote(note) {
    this.#note = typeof note === 'string' ? note.trim() : '';
    return this;
  }

  /**
   * Optional Google Maps link attached through the location button. Empty
   * emits nothing, so the default state stays byte-identical.
   * @param {string} url
   * @returns {this}
   */
  withLocation(url) {
    this.#location = typeof url === 'string' ? url.trim() : '';
    return this;
  }

  /**
   * @param {string} method
   * @returns {string}
   */
  static paymentLabel(method) {
    return OrderMessage.PAYMENT_LABELS[method] || method || '';
  }

  /**
   * @returns {string}
   */
  build() {
    let message = `${this.#template}\n\n`;

    for (const item of this.#items) {
      const lineTotal = Number(item.price) * Number(item.quantity);
      message += `• ${item.quantity}x ${item.name} - S/ ${lineTotal.toFixed(2)}\n`;
    }

    const { subtotal, deliveryFee, total } = this.#totals ?? {
      subtotal: 0,
      deliveryFee: 0,
      total: 0,
    };

    if (this.#deliveryEnabled && deliveryFee > 0) {
      message += `\n*Subtotal: S/ ${Number(subtotal).toFixed(2)}*\n`;
      message += `*Delivery: S/ ${Number(deliveryFee).toFixed(2)}*\n`;
    }

    message += `\n*Total: S/ ${Number(total).toFixed(2)}*\n\n`;
    message += `*Datos de entrega:*\n`;

    if (this.#customer) {
      message += `Nombre: ${this.#customer.name}\n`;

      if (this.#deliveryEnabled && this.#customer.address) {
        message += `Dirección: ${this.#customer.address}\n`;
      } else {
        message += `Tipo: Retiro en tienda\n`;
      }

      if (this.#location) {
        message += `Ubicación: ${this.#location}\n`;
      }

      if (this.#deliveryEnabled && this.#customer.zone) {
        message += `Zona: ${this.#customer.zone}\n`;
      }

      if (this.#note) {
        message += `Indicaciones: ${this.#note}\n`;
      }

      if (this.#customer.paymentMethod) {
        message += `Método de Pago: ${OrderMessage.paymentLabel(this.#customer.paymentMethod)}\n`;
      }
    }

    return message;
  }

  /**
   * @param {string} phone
   * @param {{ countryCode?: string }} [options]
   * @returns {string}
   */
  link(phone, options) {
    return WhatsApp.link(phone, this.build(), options);
  }

  /**
   * @param {string} phone
   * @param {{ countryCode?: string, target?: string }} [options]
   * @returns {string}
   */
  open(phone, options) {
    return WhatsApp.open(phone, this.build(), options);
  }

  /**
   * Single-product message used by the product detail dialog.
   *
   * @param {{ name: string, quantity?: number, entry?: { qty: string|number, price: string|number, bonus?: string, label?: string } | null, unitsLabel?: { one: string, other: string } | null }} product
   * @returns {string}
   */
  static forProduct({ name, quantity = 1, entry = null, unitsLabel = null }) {
    let message = `Hola, quisiera pedir ${quantity}x ${name}`;

    if (entry) {
      message += ` (${entryLabel(entry, unitsLabel)} - S/ ${entry.price})`;
      if (entry.bonus) message += ` + ${entry.bonus}`;
    }

    return `${message} del menú.`;
  }
}
