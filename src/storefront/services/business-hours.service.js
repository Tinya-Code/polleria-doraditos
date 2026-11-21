/**
 * The canonical week — Monday first, with the Spanish labels the storefront
 * renders. The keys are the ISO weekday keys the v2 `business_hours` payload
 * uses (`mon` … `sun`). Single source for every days listing (footer, closed
 * modal) and for `isOpenAt()`.
 *
 * `label` is the full name (singular day groups); `short` is the 3-letter form
 * used when several days share one group.
 * @type {Array<{ key: string, label: string, short: string }>}
 */
export const WEEK_DAYS = [
  { key: 'mon', label: 'Lunes', short: 'Lun' },
  { key: 'tue', label: 'Martes', short: 'Mar' },
  { key: 'wed', label: 'Miércoles', short: 'Mie' },
  { key: 'thu', label: 'Jueves', short: 'Jue' },
  { key: 'fri', label: 'Viernes', short: 'Vie' },
  { key: 'sat', label: 'Sábado', short: 'Sáb' },
  { key: 'sun', label: 'Domingo', short: 'Dom' },
];

const WEEK_DAY_BY_KEY = new Map(WEEK_DAYS.map((day) => [day.key, day]));

/**
 * Display name for a group of weekday keys: a lone day keeps its full name
 * ("Domingo", never "Dom"); several days become an abbreviated list.
 *
 * @param {string[]} keys
 * @returns {string}
 */
function groupLabel(keys) {
  if (keys.length === 1) return WEEK_DAY_BY_KEY.get(keys[0])?.label ?? '';
  return keys.map((key) => WEEK_DAY_BY_KEY.get(key)?.short).filter(Boolean).join(', ');
}

/**
 * Compress a week into one entry per distinct schedule.
 *
 * Days are bucketed by value — `isOpen` + `open` + `close` — so days sharing a
 * schedule group together even when a different day sits between them (Mon,
 * Tue, Thu and Sat all land in one bucket when Wed closes earlier). Buckets
 * come back in first-appearance order over the canonical Monday-first week.
 *
 * A day that never arrived in the payload is skipped: absent data is not the
 * same as "closed", and inventing a closure would state something the API
 * never said. An empty schedule therefore yields `[]`, which renders nothing.
 *
 * @param {Record<string, any> | undefined | null} businessHours
 * @returns {Array<{ keys: string[], label: string, isOpen: boolean, open: string|null, close: string|null }>}
 */
export function groupBusinessHours(businessHours) {
  const buckets = new Map();

  for (const day of WEEK_DAYS) {
    const schedule = businessHours?.[day.key];
    if (!schedule) continue;

    const bucketKey = schedule.isOpen ? `${schedule.open}|${schedule.close}` : 'closed';
    let bucket = buckets.get(bucketKey);

    if (!bucket) {
      bucket = {
        keys: [],
        isOpen: Boolean(schedule.isOpen),
        open: schedule.isOpen ? schedule.open : null,
        close: schedule.isOpen ? schedule.close : null,
      };
      buckets.set(bucketKey, bucket);
    }

    bucket.keys.push(day.key);
  }

  return [...buckets.values()].map((bucket) => ({ ...bucket, label: groupLabel(bucket.keys) }));
}

/**
 * Weekday key for a date: `Date.getDay()` runs Sunday = 0, `WEEK_DAYS`
 * runs Monday first.
 *
 * @param {Date} [date]
 * @returns {string}
 */
export function weekDayKey(date = new Date()) {
  return WEEK_DAYS[(date.getDay() + 6) % 7].key;
}

/**
 * Pure "is the restaurant open at this exact moment?" check against a raw
 * `business_hours` payload.
 *
 * Kept free of the service so the browser bundle can reuse it (the sidebar and
 * the checkout need it client-side, where the restaurant data is only loaded
 * on demand).
 *
 * A schedule that never arrived counts as open, exactly like Angular.
 *
 * @param {Record<string, any> | undefined | null} businessHours
 * @param {Date} [now]
 * @returns {boolean}
 */
export function isOpenAt(businessHours, now = new Date()) {
  if (!businessHours) return true;

  const schedule = businessHours[weekDayKey(now)];

  if (!schedule || !schedule.isOpen) return false;

  const currentTime = now.getHours() * 100 + now.getMinutes();
  const [openH, openM] = String(schedule.open).split(':').map(Number);
  const [closeH, closeM] = String(schedule.close).split(':').map(Number);

  const openTime = openH * 100 + openM;
  const closeTime = closeH * 100 + closeM;

  return currentTime >= openTime && currentTime <= closeTime;
}
