// Starting timelines for the Day plan (option 3A). start_min is minutes from midnight of the moment's day; past 1440 is after midnight.
type T = { dayOffset: -1 | 0 | 1; start_min: number; len_min: number; title: string; place?: string; outdoor?: 1; fixed?: 1 };
const h = (hh: number, mm = 0) => hh * 60 + mm;
const d0 = (start_min: number, len_min: number, title: string, x: Partial<T> = {}): T => ({ dayOffset: 0, start_min, len_min, title, ...x });

const EVENING: T[] = [
  d0(h(15), 90, 'Getting ready'),
  d0(h(16, 30), 45, 'Couple portraits', { outdoor: 1 }),
  d0(h(17, 30), 40, 'Ceremony', { outdoor: 1 }),
  d0(h(18, 15), 75, 'Drinks & photos', { outdoor: 1 }),
  d0(h(19, 30), 90, 'Dinner'),
  d0(h(21), 30, 'Speeches'),
  d0(h(21, 30), 5, 'First dance'),
  d0(h(21, 35), 170, 'Party'),
  d0(h(23, 30), 10, 'Fireworks', { outdoor: 1, fixed: 1 }),
  d0(h(24, 30), 5, 'Last song'),
];

export const TEMPLATES: { id: 'evening' | 'daytime' | 'destination'; name: string; moments: T[] }[] = [
  { id: 'evening', name: 'Evening wedding', moments: EVENING },
  {
    id: 'daytime', name: 'Daytime wedding', moments: [
      d0(h(9), 90, 'Getting ready'), d0(h(11), 40, 'Ceremony'), d0(h(11, 45), 45, 'Group photos', { outdoor: 1 }), d0(h(13), 120, 'Lunch'),
      d0(h(15), 30, 'Speeches'), d0(h(15, 30), 15, 'Cake'), d0(h(15, 45), 5, 'First dance'), d0(h(15, 50), 190, 'Party'),
    ],
  },
  {
    id: 'destination', name: 'Destination, 3 days', moments: [
      { dayOffset: -1, start_min: h(15), len_min: 180, title: 'Arrivals' },
      { dayOffset: -1, start_min: h(19), len_min: 120, title: 'Welcome drinks' },
      { dayOffset: -1, start_min: h(20, 30), len_min: 120, title: 'Welcome dinner' },
      ...EVENING,
      { dayOffset: 1, start_min: h(11), len_min: 150, title: 'Recovery brunch' },
      { dayOffset: 1, start_min: h(14), len_min: 180, title: 'Pool afternoon' },
      { dayOffset: 1, start_min: h(17), len_min: 60, title: 'Farewell' },
    ],
  },
];

// the template's moments as POST bodies, dated from the wedding day
export const fromTemplate = (t: (typeof TEMPLATES)[number], date: string) => t.moments.map(({ dayOffset, ...m }) => ({
  ...m, day: new Date(Date.parse(date + 'T00:00:00Z') + dayOffset * 86400000).toISOString().slice(0, 10),
}));

// one plan's starting timeline, picked by the plan's name (option names match the Add a plan quick picks)
type R = { start_min: number; len_min: number; title: string; outdoor?: 1 };
const r = (start_min: number, len_min: number, title: string, x: Partial<R> = {}): R => ({ start_min, len_min, title, ...x });
export const PLAN_TEMPLATES: { name: string; match: RegExp; rows: R[] }[] = [
  { name: 'Mehendi', match: /mehe?n?di|henna/i, rows: [r(h(15), 30, 'Guests arrive'), r(h(15, 30), 180, 'Mehendi for the bride'), r(h(16), 120, 'Mehendi for guests'), r(h(17), 60, 'Snacks and chai'), r(h(18, 30), 120, 'Music and dance')] },
  { name: 'Haldi', match: /haldi/i, rows: [r(h(10), 30, 'Guests arrive'), r(h(10, 30), 60, 'Haldi ceremony'), r(h(11, 30), 30, 'Family photos'), r(h(12), 90, 'Lunch')] },
  { name: 'Sangeet', match: /sangeet/i, rows: [r(h(19), 60, 'Welcome drinks'), r(h(20), 60, 'Family performances'), r(h(21), 90, 'Dinner'), r(h(22, 30), 120, 'Dance floor open')] },
  { name: 'Cocktail', match: /cocktail/i, rows: [r(h(19), 60, 'Welcome drinks'), r(h(20), 20, 'Toasts'), r(h(20, 30), 150, 'Canapés and music')] },
  { name: 'Welcome dinner', match: /welcome/i, rows: [r(h(19), 60, 'Arrivals and drinks'), r(h(20), 120, 'Dinner'), r(h(22), 15, 'Welcome speech')] },
  { name: 'Pre-wedding shoot', match: /pre-?wedding|shoot/i, rows: [r(h(9), 90, 'Hair and makeup'), r(h(10, 30), 60, 'Photos at location 1', { outdoor: 1 }), r(h(12), 60, 'Lunch and outfit change'), r(h(16, 30), 60, 'Photos at location 2', { outdoor: 1 }), r(h(17, 30), 45, 'Golden hour portraits', { outdoor: 1 })] },
  { name: 'Reception', match: /reception/i, rows: [r(h(19), 45, 'Guests arrive'), r(h(19, 45), 10, 'Couple entrance'), r(h(20), 90, 'Dinner'), r(h(21, 30), 30, 'Speeches'), r(h(22), 5, 'First dance'), r(h(22, 5), 175, 'Party')] },
  { name: 'Brunch', match: /brunch/i, rows: [r(h(11), 120, 'Brunch'), r(h(13), 30, 'Farewell')] },
  { name: 'Wedding day', match: /wedding|shaadi|ceremony/i, rows: EVENING.map(({ dayOffset, ...m }) => m) },
];
export const planTemplate = (name: string) => PLAN_TEMPLATES.find(t => t.match.test(name)) ?? null;
