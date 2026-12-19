// The sample's rules that do not touch the page: the wedding date, the days left, running late, and what the DJ's page shows. Tested in test/dash-logic.test.ts.

export type Moment = { id: string; t: number; late: number; fix: boolean; title: string };

const pad = (n: number) => String(n).padStart(2, '0');

// The sample never shows a past date: the first Saturday on or after today + 60 days (local calendar days)
export const weddingDate = (now: Date = new Date()): Date => {
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 60);
  d.setDate(d.getDate() + ((6 - d.getDay() + 7) % 7));
  return d;
};

// Whole calendar days from today to the wedding, so the hour of the day and clock changes do not matter
export const daysLeft = (wed: Date, now: Date = new Date()): number =>
  Math.max(0, Math.round((Date.UTC(wed.getFullYear(), wed.getMonth(), wed.getDate()) - Date.UTC(now.getFullYear(), now.getMonth(), now.getDate())) / 864e5));

// A payment date that many days before the wedding, as 2027-05-15
export const dueDate = (wed: Date, before: number): string => {
  const d = new Date(wed.getFullYear(), wed.getMonth(), wed.getDate() - before);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

const NAMES = {
  en: { days: ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'], months: ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'] },
  it: { days: ['Domenica', 'Lunedì', 'Martedì', 'Mercoledì', 'Giovedì', 'Venerdì', 'Sabato'], months: ['gennaio', 'febbraio', 'marzo', 'aprile', 'maggio', 'giugno', 'luglio', 'agosto', 'settembre', 'ottobre', 'novembre', 'dicembre'] },
};
// 'Saturday 12 June 2027' or 'Sabato 12 giugno 2027'; day false leaves out the weekday
export const longDate = (d: Date, lang: 'en' | 'it' = 'en', day = true): string => {
  const n = NAMES[lang];
  return `${day ? n.days[d.getDay()] + ' ' : ''}${d.getDate()} ${n.months[d.getMonth()]} ${d.getFullYear()}`;
};

export const clock = (m: number): string => `${pad(Math.floor(m / 60) % 24)}:${pad(m % 60)}`;
export const at = (m: { t: number; late: number }): number => m.t + m.late;

// Running late from one moment: it and everything after it moves, fixed moments stay. Returns what undo needs.
export const shift = (day: Moment[], id: string, n: number): [string, number][] => {
  const i = day.findIndex(m => m.id === id);
  const was = day.map((m): [string, number] => [m.id, m.late]);
  day.forEach((m, k) => {
    if (k >= i && !m.fix) m.late += n;
  });
  return was;
};
export const restore = (day: Moment[], was: [string, number][]): void => {
  for (const [id, late] of was) {
    const m = day.find(x => x.id === id);
    if (m) m.late = late;
  }
};

// Luca's page, in Italian: his arrival, then every moment of the day at its current time. Fixed ones say so.
const IT: Record<string, string> = { Ceremony: 'Cerimonia', Drinks: 'Aperitivo', Dinner: 'Cena', Speeches: 'Discorsi', Cake: 'Taglio della torta', 'First dance': 'Primo ballo', Sparklers: 'Stelle scintillanti', Fireworks: 'Fuochi d’artificio' };
export const djRows = (day: Moment[], arrives = '16:00'): [title: string, time: string, fixed: boolean][] => [
  ['Arrivo e montaggio', arrives, false],
  ...day.map((m): [string, string, boolean] => [(IT[m.title] || m.title) + (m.fix ? ' (fisso)' : ''), clock(at(m)), m.fix]),
];
