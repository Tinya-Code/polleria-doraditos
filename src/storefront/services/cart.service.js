import { ReactiveValue } from '../utils/reactive.js';
import { isOpenAt } from './business-hours.service.js';
import { entryLabel } from '../utils/entry-label.js';

/**
 * localStorage key holding the picked delivery zone id. Exported because the
 * drawer resolves the initial fee from it at boot while the checkout form
 * writes it on every pick — both must agree on the exact key.
 */
export const ZONE_STORAGE_KEY = 'delivery_zone';

/**
 * CartService — the order cart, reactive on purpose.
 *
 * Cart contents drive the sidebar, the header counter and the WhatsApp order
 * message, so unlike the rest of the data this one is *not* static: every
 * mutation notifies the subscribers registered through `subscribe()`.
 *
 * ```js
 * const unsubscribe = cart.subscribe(({ items, total }) => render(items, total));
 *
 * cart.addItem(product, 2, priceRangeEntry);
 * ```
 *
 * State lives in `ReactiveValue` instances (`cart.items`, `cart.isOpen`,
 * `cart.isBusinessClosed`, `cart.deliveryFee`), so you can also subscribe to
 * one of them directly.
 */

export class CartService {
  /** Cart lines. */
  items = new ReactiveValue([]);

  /** Sidebar visibility. */
  isOpen = new ReactiveValue(false);

  /** "Restaurant is closed" modal visibility. */
  isBusinessClosed = new ReactiveValue(false);

  #deliveryFee = new ReactiveValue(null);
  #maxQuantity = null;
  #closedWarningAck = false;
  #pendingAfterClosedWarning = null;

  /**
   * Configure runtime settings (delivery fee, max item count).
   * Setting the fee notifies subscribers, so a zone pick re-renders totals.
   * @param {{ deliveryFee?: number, maxQuantity?: number }} options
   */
  configure({ deliveryFee, maxQuantity } = {}) {
    if (typeof deliveryFee === 'number' && !Number.isNaN(deliveryFee)) {
      this.#deliveryFee.set(deliveryFee);
    }
    if (typeof maxQuantity === 'number' && !Number.isNaN(maxQuantity)) {
      this.#maxQuantity = maxQuantity;
    }
  }

  // ─── Derived values (recomputed on every read) ─────────────────────────────

  /** @returns {number} total units in the cart */
  get count() {
    return this.items.get().reduce((acc, item) => acc + item.quantity, 0);
  }

  /** @returns {number} */
  get subtotal() {
    return this.items.get().reduce((acc, item) => acc + item.price * item.quantity, 0);
  }

  /** @returns {number} */
  get deliveryFee() {
    if (this.#deliveryFee.get() === null && typeof document !== 'undefined') {
      const drawer = document.querySelector('[data-cart-drawer]');
      if (drawer?.dataset.deliveryFee !== undefined) {
        this.#deliveryFee.set(Number(drawer.dataset.deliveryFee) || 0);
      }
    }
    return this.#deliveryFee.get() ?? 0;
  }

  /** @returns {number} */
  get total() {
    return this.subtotal + this.deliveryFee;
  }

  /** @returns {boolean} */
  get isEmpty() {
    return this.items.get().length === 0;
  }

  /** @returns {number} */
  get maxQuantity() {
    if (this.#maxQuantity === null && typeof document !== 'undefined') {
      const drawer = document.querySelector('[data-cart-drawer]');
      if (drawer?.dataset.maxQuantity !== undefined) {
        this.#maxQuantity = Number(drawer.dataset.maxQuantity) || 99;
      }
    }
    return this.#maxQuantity ?? 99;
  }

  /**
   * Everything the UI needs to paint, in one object.
   * @returns {{ items: any[], count: number, subtotal: number, deliveryFee: number, total: number, isEmpty: boolean, isOpen: boolean, isBusinessClosed: boolean }}
   */
  get snapshot() {
    return {
      items: this.items.get(),
      count: this.count,
      subtotal: this.subtotal,
      deliveryFee: this.deliveryFee,
      total: this.total,
      isEmpty: this.isEmpty,
      isOpen: this.isOpen.get(),
      isBusinessClosed: this.isBusinessClosed.get(),
    };
  }

  // ─── Mutations ────────────────────────────────────────────────────────────

  /**
   * Add a product, optionally bound to one of its price-range entries.
   * Re-adding the same product/entry pair increments the existing line.
   *
   * @param {{ id: any, name: string, price?: number, image?: { url?: string } }} product — any v2 orderable (`MenuProduct` | `Combo` | `Promotion`)
   * @param {number} [quantity]
   * @param {{ qty: number, price: number, bonus?: string, label?: string } | null} [selectedEntry]
   * @returns {this}
   */
  /**
   * Checks opening hours before cart/checkout actions.
   * Strict mode blocks outside hours; non-strict mode warns once via the modal
   * and resumes `onProceed` when the customer confirms.
   *
   * @param {(() => void) | null} [onProceed]
   * @returns {boolean} `true` if the action may proceed immediately
   */
  guardBusinessHours(onProceed = null) {
    if (typeof document === 'undefined') return true;
    const hoursEl = document.getElementById('business-hours-data');
    if (!hoursEl) return true;
    try {
      const raw = JSON.parse(hoursEl.getAttribute('data-business-hours') || 'null');
      if (isOpenAt(raw)) return true;
    } catch {
      return true;
    }
    const strict = hoursEl.getAttribute('data-strict-schedule') !== 'false';
    if (strict) {
      this.#pendingAfterClosedWarning = null;
      this.showBusinessClosedModal();
      return false;
    }
    if (this.#closedWarningAck) return true;
    this.#pendingAfterClosedWarning = typeof onProceed === 'function' ? onProceed : null;
    this.showBusinessClosedModal();
    return false;
  }

  /**
   * Acknowledges outside-hours ordering when strict schedule is off, closes
   * the warning modal, and runs any deferred action.
   *
   * @returns {this}
   */
  continueOutsideHours() {
    this.#closedWarningAck = true;
    const next = this.#pendingAfterClosedWarning;
    this.closeBusinessClosedModal();
    next?.();
    return this;
  }

  addItem(product, quantity = 1, selectedEntry = null) {
    if (!this.guardBusinessHours(() => this.addItem(product, quantity, selectedEntry))) {
      return this;
    }

    const currentItems = this.items.get();

    const entryId = selectedEntry ? `-${selectedEntry.qty}-${selectedEntry.price}` : '';
    const cartItemId = `${product.id}${entryId}`;

    const existingItem = currentItems.find((item) => item.id === cartItemId);

    if (existingItem) {
      this.updateQuantity(cartItemId, existingItem.quantity + quantity);
      this.open();
      return this;
    }

    if (quantity > this.maxQuantity) return this;

    const rawPrice = selectedEntry ? selectedEntry.price : product.price;
    const resolvedPrice = typeof rawPrice === 'number' && !Number.isNaN(rawPrice) ? rawPrice : 0;

    const entrySuffix = selectedEntry
      ? ` — ${entryLabel(selectedEntry, product.price_range?.units_label)}`
      : '';

    const newItem = {
      id: cartItemId,
      originalProductId: product.id,
      name: `${product.name}${entrySuffix}`,
      price: resolvedPrice,
      quantity,
      image_url: product.image?.url,
      selectedEntry: selectedEntry
        ? {
            qty: selectedEntry.qty,
            price: selectedEntry.price,
            bonus: selectedEntry.bonus,
            label: selectedEntry.label,
          }
        : undefined,
    };

    this.items.set([...currentItems, newItem]);
    this.open();
    return this;
  }

  /**
   * @param {string} cartItemId
   * @param {number} quantity  values below 1 remove the line
   * @returns {this}
   */
  updateQuantity(cartItemId, quantity) {
    if (quantity <= 0) {
      this.removeItem(cartItemId);
      return this;
    }

    if (quantity > this.maxQuantity) return this;

    this.items.update((items) =>
      items.map((item) => (item.id === cartItemId ? { ...item, quantity } : item)),
    );

    return this;
  }

  /**
   * @param {string} cartItemId
   * @returns {this}
   */
  removeItem(cartItemId) {
    this.items.update((items) => items.filter((item) => item.id !== cartItemId));
    return this;
  }

  /**
   * @returns {this}
   */
  clear() {
    this.items.set([]);
    return this;
  }

  /**
   * @returns {this}
   */
  open() {
    this.isOpen.set(true);
    return this;
  }

  /**
   * @returns {this}
   */
  close() {
    this.isOpen.set(false);
    return this;
  }

  /**
   * @returns {this}
   */
  toggle() {
    this.isOpen.set(!this.isOpen.get());
    return this;
  }

  /**
   * @returns {this}
   */
  showBusinessClosedModal() {
    this.isBusinessClosed.set(true);
    return this;
  }

  /**
   * @returns {this}
   */
  closeBusinessClosedModal() {
    this.#pendingAfterClosedWarning = null;
    this.isBusinessClosed.set(false);
    return this;
  }

  // ─── Reactivity ───────────────────────────────────────────────────────────

  /**
   * Get notified whenever the cart changes (items, sidebar or closed modal).
   *
   * @param {(state: ReturnType<CartService['snapshot']>, previous: ReturnType<CartService['snapshot']> | null) => void} listener
   * @param {{ immediate?: boolean }} [options]
   * @returns {() => void} unsubscribe
   */
  subscribe(listener, { immediate = false } = {}) {
    const notify = (previous = null) => listener(this.snapshot, previous);

    const offs = [
      this.items.subscribe(() => notify()),
      this.isOpen.subscribe(() => notify()),
      this.isBusinessClosed.subscribe(() => notify()),
      this.#deliveryFee.subscribe(() => notify()),
    ];

    if (immediate) notify();

    return () => offs.forEach((dispose) => dispose());
  }
}

/** Shared instance used by the components. */
export const cartService = new CartService();
