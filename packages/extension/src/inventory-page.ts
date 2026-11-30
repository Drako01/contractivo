const PAGE_SIZE = 100;

export type InventoryPage<T> = Readonly<{
  items: readonly T[];
  page: number;
  start: number;
  end: number;
  total: number;
  hasPrevious: boolean;
  hasNext: boolean;
}>;

/** Keep each rendered list bounded while allowing every declared entry to be inspected. */
export function inventoryPage<T>(entries: readonly T[], requested = 0): InventoryPage<T> {
  const total = entries.length;
  const last = Math.max(0, Math.ceil(total / PAGE_SIZE) - 1);
  const page = Math.min(last, Math.max(0, Number.isSafeInteger(requested) ? requested : 0));
  const offset = page * PAGE_SIZE;
  return {
    items: entries.slice(offset, offset + PAGE_SIZE),
    page,
    start: total ? offset + 1 : 0,
    end: Math.min(total, offset + PAGE_SIZE),
    total,
    hasPrevious: page > 0,
    hasNext: page < last,
  };
}
