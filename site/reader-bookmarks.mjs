export const BOOKMARK_FORMAT = 'alkitab-api-bookmarks';

export function validBookmark(item) {
  return item && typeof item.version === 'string' && /^[a-z0-9-]{1,40}$/.test(item.version)
    && typeof item.book === 'string' && /^[a-z0-9]{2,12}$/.test(item.book)
    && Number.isInteger(item.chapter) && item.chapter >= 1 && item.chapter <= 150
    && Number.isInteger(item.verse) && item.verse >= 1 && item.verse <= 200;
}

export function normalizeBookmarks(items) {
  if (!Array.isArray(items)) throw new Error('Daftar penanda ayat tidak valid.');
  const unique = new Map();
  for (const item of items) {
    if (!validBookmark(item)) throw new Error('Ada penanda ayat yang tidak valid.');
    const ref = { version: item.version, book: item.book, chapter: item.chapter, verse: item.verse };
    unique.set(`${ref.version}/${ref.book}/${ref.chapter}/${ref.verse}`, ref);
    if (unique.size > 100) throw new Error('Maksimal 100 penanda ayat.');
  }
  return [...unique.values()];
}

export function exportBookmarks(items) {
  return JSON.stringify({ format: BOOKMARK_FORMAT, version: 1, items: normalizeBookmarks(items) }, null, 2) + '\n';
}

export function importBookmarks(text) {
  let payload;
  try { payload = JSON.parse(text); } catch { throw new Error('Berkas bukan JSON yang valid.'); }
  if (payload?.format !== BOOKMARK_FORMAT || payload.version !== 1) throw new Error('Format berkas penanda ayat tidak dikenal.');
  return normalizeBookmarks(payload.items);
}
