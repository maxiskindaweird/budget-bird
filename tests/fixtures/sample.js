// Sample data for tests and screenshots only. Never shipped in docs/.

/** Small deterministic PRNG (mulberry32). */
export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const pad = (n) => String(n).padStart(2, '0');
function addDays(iso, n) {
  const [y, m, d] = iso.split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1, d + n));
  return `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())}`;
}

export function emptyState() {
  return {
    version: 1,
    settings: { theme: 'budget-bird', sound: true, monthStartDay: 1 },
    entries: [],
    presets: [],
    budgets: [],
    bills: [],
    goals: [],
    goalMoves: [],
    autoSave: { enabled: false, goalId: null, percent: 10 },
    ui: { alertsShown: [], dismissed: [], bannerDone: true, lastBackupAt: null },
  };
}

/** n spending/income entries with random whole-cent amounts. */
export function manyEntries(n, seed = 7) {
  const r = rng(seed);
  const entries = [];
  for (let i = 0; i < n; i++) {
    const type = r() < 0.2 ? 'in' : 'out';
    entries.push({
      id: `e${i}`,
      type,
      name: type === 'in' ? 'Allowance' : 'Lunch',
      amount: 1 + Math.floor(r() * 250000),
      categoryId: type === 'in' ? 'allowance' : 'food',
      date: addDays('2026-01-01', Math.floor(r() * 340)),
      note: '',
      createdAt: 1_760_000_000_000 + i,
    });
  }
  return entries;
}

const SPENDS = [
  ['Canteen lunch', 'food', 4800, 0.9],
  ['Bubble tea', 'food', 2800, 0.35],
  ['MTR', 'transport', 1250, 0.8],
  ['Minibus', 'transport', 790, 0.3],
  ['7-Eleven snacks', 'food', 2300, 0.3],
  ['Cinema', 'fun', 10500, 0.05],
  ['Uniqlo', 'shopping', 29900, 0.03],
  ['Stationery', 'school', 4500, 0.05],
  ['Arcade', 'fun', 6000, 0.06],
  ['Dim sum with friends', 'food', 9600, 0.08],
];

/** About three months of realistic records ending on `today`. */
export function sampleState(today = '2026-12-11', { monthStartDay = 1, theme = 'budget-bird' } = {}) {
  const r = rng(42);
  const s = emptyState();
  s.settings = { theme, sound: true, monthStartDay };
  let id = 0;
  let t = 1_760_000_000_000;
  const start = addDays(today, -95);
  for (let i = 0; i <= 95; i++) {
    const date = addDays(start, i);
    const dow = new Date(date + 'T00:00:00Z').getUTCDay();
    if (dow === 1) s.entries.push({ id: `s${id++}`, type: 'in', name: 'Weekly allowance', amount: 85000, categoryId: 'allowance', date, note: '', createdAt: (t += 1000) });
    for (const [name, cat, amount, p] of SPENDS) {
      if (r() < p * (dow === 0 || dow === 6 ? 0.6 : 1)) {
        s.entries.push({ id: `s${id++}`, type: 'out', name, amount, categoryId: cat, date, note: '', createdAt: (t += 1000) });
      }
    }
  }
  s.entries.push({ id: `s${id++}`, type: 'in', name: 'Birthday money', amount: 200000, categoryId: 'gift', date: addDays(today, -40), note: 'From grandma', createdAt: (t += 1000) });
  s.presets = [
    { id: 'p1', name: 'Canteen lunch', type: 'out', amount: 4800, categoryId: 'food' },
    { id: 'p2', name: 'MTR', type: 'out', amount: 1250, categoryId: 'transport' },
    { id: 'p3', name: 'Bubble tea', type: 'out', amount: 2800, categoryId: 'food' },
  ];
  s.budgets = [
    { categoryId: 'food', limit: 120000 },
    { categoryId: 'transport', limit: 40000 },
    { categoryId: 'fun', limit: 30000 },
  ];
  s.bills = [
    { id: 'b1', name: 'Phone plan', amount: 9800, categoryId: 'phone', start: '2026-09-15', every: { unit: 'month', n: 1 }, skipped: [] },
    { id: 'b2', name: 'Spotify', amount: 7800, categoryId: 'fun', start: '2026-10-03', every: { unit: 'month', n: 1 }, skipped: [] },
  ];
  // Phone plan paid up to last month, Spotify up to this month.
  for (const due of ['2026-09-15', '2026-10-15', '2026-11-15']) {
    s.entries.push({ id: `s${id++}`, type: 'out', name: 'Phone plan', amount: 9800, categoryId: 'phone', date: due, note: '', createdAt: (t += 1000), billId: 'b1', dueDate: due });
  }
  for (const due of ['2026-10-03', '2026-11-03', '2026-12-03']) {
    s.entries.push({ id: `s${id++}`, type: 'out', name: 'Spotify', amount: 7800, categoryId: 'fun', date: due, note: '', createdAt: (t += 1000), billId: 'b2', dueDate: due });
  }
  s.goals = [
    { id: 'g1', name: 'Emergency fund', target: 1000000, deadline: null },
    { id: 'g2', name: 'New headphones', target: 120000, deadline: '2027-03-31' },
  ];
  s.goalMoves = [
    { id: 'm1', goalId: 'g1', amount: 100000, date: addDays(today, -60), createdAt: (t += 1000) },
    { id: 'm2', goalId: 'g1', amount: 50000, date: addDays(today, -30), createdAt: (t += 1000) },
    { id: 'm3', goalId: 'g2', amount: 30000, date: addDays(today, -20), createdAt: (t += 1000) },
  ];
  s.entries.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.createdAt - b.createdAt));
  return s;
}
