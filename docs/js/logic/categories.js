// Categories (FEATURES-2.md §4). The built-in list until you change it in Settings →
// Categories; from then on the save holds your own list, in your order. Everything links by
// id, so a rename carries the history with it. An archived category keeps its history but
// leaves the pickers. Two hidden built-ins never appear in any picker and can't be renamed or
// archived: Adjustment (balance fixes and the opening balance) and Owed (money paid back to you).

export const ADJUST = 'adjust';
export const OWED = 'owed';
export const MAX_ACTIVE = 20;
export const NAME_MAX = 24;

export const DEFAULT_CATEGORIES = [
  { id: 'food', type: 'out', name: 'Food' },
  { id: 'transport', type: 'out', name: 'Transport' },
  { id: 'shopping', type: 'out', name: 'Shopping' },
  { id: 'fun', type: 'out', name: 'Fun' },
  { id: 'school', type: 'out', name: 'School' },
  { id: 'phone', type: 'out', name: 'Phone' },
  { id: 'other', type: 'out', name: 'Other' },
  { id: 'allowance', type: 'in', name: 'Allowance' },
  { id: 'pay', type: 'in', name: 'Pay' },
  { id: 'gift', type: 'in', name: 'Gift' },
  { id: 'other-in', type: 'in', name: 'Other' },
];

const HIDDEN_NAMES = { [ADJUST]: 'Adjustment', [OWED]: 'Owed' };
export const isHidden = (id) => id === ADJUST || id === OWED;

/** Every category in your order, archived ones included (not the hidden built-ins). */
export const allCategories = (state) => state?.categories ?? DEFAULT_CATEGORIES;

/** One type's categories in your order: active ones, or with { archived: true } the archived. */
export function listCategories(state, type, { archived = false } = {}) {
  return allCategories(state).filter((c) => c.type === type && !!c.archived === archived);
}

export const findCategory = (state, id) => allCategories(state).find((c) => c.id === id) ?? null;

export function categoryName(id, state) {
  if (isHidden(id)) return HIDDEN_NAMES[id];
  return findCategory(state, id)?.name ?? 'Other';
}

/** Does `id` name a category of this type (archived included)? Hidden built-ins are not. */
export function isCategory(state, id, type) {
  const c = findCategory(state, id);
  return !!c && (type === undefined || c.type === type);
}

/** The first active category of a type: where a new entry starts. */
export const defaultCategory = (state, type) => listCategories(state, type)[0]?.id ?? null;

export const activeCount = (state) => allCategories(state).filter((c) => !c.archived).length;

/** Why a name can't be used for a new or renamed category, or null: 1–24 characters, and no
 *  other category of the same type has it (case ignored). */
export function nameProblem(state, type, name, exceptId = null) {
  const n = String(name ?? '').trim();
  if (!n) return 'Enter a name.';
  if (n.length > NAME_MAX) return `Use ${NAME_MAX} characters or fewer.`;
  const key = n.toLocaleLowerCase();
  const taken = allCategories(state).some((c) => c.type === type && c.id !== exceptId && c.name.trim().toLocaleLowerCase() === key);
  return taken ? 'You already have a category with that name.' : null;
}

/** Has anything ever used this category? Then it can be archived but not deleted. */
export function categoryInUse(state, id) {
  return (
    state.entries.some((e) => e.categoryId === id) ||
    state.presets.some((p) => p.categoryId === id) ||
    state.bills.some((b) => b.categoryId === id) ||
    (state.owed ?? []).some((o) => o.categoryId === id)
  );
}

/** A picker's order: the 6 you use most (most first), then the rest in your order. */
export function pickerOrder(state, type) {
  const list = listCategories(state, type);
  const uses = new Map();
  for (const e of state.entries) if (e.type === type) uses.set(e.categoryId, (uses.get(e.categoryId) || 0) + 1);
  const top = list
    .filter((c) => uses.get(c.id))
    .map((c, i) => ({ c, i, n: uses.get(c.id) }))
    .sort((a, b) => b.n - a.n || a.i - b.i)
    .slice(0, 6)
    .map((x) => x.c);
  const picked = new Set(top.map((c) => c.id));
  return [...top, ...list.filter((c) => !picked.has(c.id))];
}

/** A picker's options, keeping `currentId` in the list when it has since been archived
 *  (an old entry being edited keeps its category until you change it). */
export function pickerOptions(state, type, currentId = null) {
  const list = pickerOrder(state, type);
  const cur = currentId && !list.some((c) => c.id === currentId) ? findCategory(state, currentId) : null;
  return cur && cur.type === type ? [...list, cur] : list;
}
