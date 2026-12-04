import assert from 'node:assert/strict';
import test from 'node:test';
import { READING_PLANS, planDateForBooks } from './reader-plans.mjs';
import { exportBookmarks, importBookmarks, normalizeBookmarks } from './reader-bookmarks.mjs';
import { searchCorpus } from './reader-search-core.mjs';

test('static plans match API chapter partition and UTC dates', () => {
  const books = [
    { id: 'old', testament: 'OT', chapters: 929 },
    { id: 'new', testament: 'NT', chapters: 260 },
  ];
  assert.equal(READING_PLANS.length, 3);
  const first = planDateForBooks(books, 'bible-365', '2028-01-01', '2028-01-01');
  assert.equal(first.day, 1);
  assert.deepEqual(first.readings, [{ book: 'old', chapter: 1 }, { book: 'old', chapter: 2 }, { book: 'old', chapter: 3 }]);
  const last = planDateForBooks(books, 'bible-365', '2028-12-30', '2028-01-01');
  assert.equal(last.day, 365);
  assert.deepEqual(last.readings.at(-1), { book: 'new', chapter: 260 });
  const nt = planDateForBooks(books, 'nt-30', '2028-01-01', '2028-01-01');
  assert.equal(nt.readings.length, 8);
  assert.equal(nt.readings[0].book, 'new');
  assert.throws(() => planDateForBooks(books, 'bible-365', '2027-12-31', '2028-01-01'));
  assert.throws(() => planDateForBooks(books, 'bible-365', '2028-02-30', '2028-01-01'));
});

test('search excludes held aliases and applies all/any/phrase modes', () => {
  const data = { books: [{ id: 'john', chapter_data: [{ number: 1, verses: [
    { verse: 1, type: 'content', content: 'Kasih dan setia' },
    { verse: 2, type: 'content', content: 'Kasih dan setia', alias_of: { book: 'john', chapter: 1, verse: 1 } },
    { verse: 3, type: 'content', content: 'Setia selalu' },
  ] }] }] };
  assert.equal(searchCorpus(data, 'owb-id-l', 'kasih dan', 'phrase').total, 1);
  assert.equal(searchCorpus(data, 'owb-id-l', 'kasih setia', 'all').total, 1);
  assert.equal(searchCorpus(data, 'owb-id-l', 'kasih setia', 'any').total, 2);
});

test('bookmark backup round trips and rejects invalid data', () => {
  const item = { version: 'owb-id-l', book: 'john', chapter: 3, verse: 16 };
  assert.deepEqual(importBookmarks(exportBookmarks([item])), [item]);
  assert.deepEqual(normalizeBookmarks([item, item]), [item]);
  assert.throws(() => importBookmarks('{oops'));
  assert.throws(() => importBookmarks(JSON.stringify({ format: 'unknown', version: 1, items: [item] })));
  assert.throws(() => normalizeBookmarks([{ ...item, verse: -1 }]));
});
