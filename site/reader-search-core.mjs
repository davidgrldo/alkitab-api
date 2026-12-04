export function searchCorpus(data, version, query, mode = 'phrase', limit = 30) {
  const q = query.toLocaleLowerCase().trim();
  if (!q) return { hits: [], total: 0, offset: 0 };
  const terms = q.split(/\s+/);
  const hits = [];
  for (const book of data.books) for (const chapter of book.chapter_data) for (const verse of chapter.verses) {
    if (verse.type !== 'content' || verse.alias_of) continue;
    const text = verse.content.toLocaleLowerCase();
    const count = terms.filter((term) => text.includes(term)).length;
    const phrase = text.includes(q);
    if ((mode === 'phrase' && !phrase) || (mode === 'all' && count !== terms.length) || (mode === 'any' && !count)) continue;
    hits.push({ version, book: book.id, chapter: chapter.number, verse, score: count + (phrase ? 10 : 0) });
  }
  hits.sort((a, b) => b.score - a.score);
  return { hits: hits.slice(0, limit), total: hits.length, offset: 0 };
}
