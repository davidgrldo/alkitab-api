export const READING_PLANS = [
  { id: 'bible-365', name: 'Seluruh Alkitab dalam 365 hari', days: 365, scope: 'all', chapters: 1189 },
  { id: 'bible-90', name: 'Seluruh Alkitab dalam 90 hari', days: 90, scope: 'all', chapters: 1189 },
  { id: 'nt-30', name: 'Perjanjian Baru dalam 30 hari', days: 30, scope: 'NT', chapters: 260 },
];

export function planDateForBooks(books, id, dateText, startText) {
  const plan = READING_PLANS.find((item) => item.id === id);
  if (!plan) throw new Error('Rencana baca tidak dikenal.');
  const parseDate = (text) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) throw new Error('Tanggal harus berformat YYYY-MM-DD.');
    const date = new Date(`${text}T00:00:00Z`);
    if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== text) throw new Error('Tanggal tidak valid.');
    return date;
  };
  const date = parseDate(dateText);
  const start = parseDate(startText);
  const day = Math.round((date - start) / 86400000) + 1;
  if (day < 1 || day > plan.days) throw new Error(`Tanggal bacaan harus antara hari 1 dan ${plan.days}.`);
  const chapters = books.filter((book) => plan.scope !== 'NT' || book.testament === 'NT')
    .flatMap((book) => Array.from({ length: book.chapters }, (_, index) => ({ book: book.id, chapter: index + 1 })));
  if (chapters.length !== plan.chapters) throw new Error('Rencana baca memerlukan terjemahan lengkap.');
  const from = Math.floor((day - 1) * chapters.length / plan.days);
  const to = Math.floor(day * chapters.length / plan.days);
  return { plan: id, day, days: plan.days, readings: chapters.slice(from, to), date: dateText, start_date: startText };
}
