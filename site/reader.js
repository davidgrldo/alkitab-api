import { READING_PLANS, planDateForBooks } from './reader-plans.mjs';
import { normalizeBookmarks, exportBookmarks, importBookmarks } from './reader-bookmarks.mjs';

(() => {
  const $ = (id) => document.getElementById(id);
  const ui = {
    apiUrl: $('apiUrl'), connectionForm: $('connectionForm'), connectionStatus: $('connectionStatus'),
    sampleButton: $('sampleButton'), sourceBadge: $('sourceBadge'),
    version: $('versionSelect'), book: $('bookSelect'), chapter: $('chapterSelect'),
    prev: $('prevButton'), next: $('nextButton'), chapterLabel: $('chapterLabel'),
    translationInfo: $('translationInfo'), verses: $('verses'),
    searchForm: $('searchForm'), searchQuery: $('searchQuery'), searchMode: $('searchMode'),
    searchSummary: $('searchSummary'), searchResults: $('searchResults'),
    planForm: $('planForm'), plan: $('planSelect'), planStart: $('planStart'), planDate: $('planDate'),
    planSummary: $('planSummary'), planResults: $('planResults'),
    bookmarkResults: $('bookmarkResults'), fontSmaller: $('fontSmaller'), fontLarger: $('fontLarger'),
    exportBookmarks: $('exportBookmarks'), importBookmarks: $('importBookmarks'),
    comparisonPanel: $('comparisonPanel'), compareSelect: $('compareSelect'), compareStatus: $('compareStatus'),
    compareLeft: $('compareLeft'), compareRight: $('compareRight'),
    compareLeftTitle: $('compareLeftTitle'), compareRightTitle: $('compareRightTitle'),
  };
  const state = { api: null, translations: [], books: [], coverage: null, current: null, mode: 'sample', bookmarks: [] };
  let worker = null;
  let nextSearchId = 0;
  const pendingSearches = new Map();
  let compareRequest = 0;
  let searchRequest = 0;

  function searchInWorker(version, file, query, mode) {
    if (!('Worker' in window)) return Promise.reject(new Error('Web Worker tidak tersedia.'));
    if (!worker) {
      worker = new Worker('reader-search-worker.js', { type: 'module' });
      worker.onmessage = ({ data }) => {
        const pending = pendingSearches.get(data.id);
        if (!pending) return;
        pendingSearches.delete(data.id);
        clearTimeout(pending.timer);
        if (data.error) pending.reject(new Error(data.error));
        else pending.resolve(data.result);
      };
      worker.onerror = () => {
        for (const pending of pendingSearches.values()) { clearTimeout(pending.timer); pending.reject(new Error('Pencarian latar gagal.')); }
        pendingSearches.clear(); worker.terminate(); worker = null;
      };
    }
    const id = ++nextSearchId;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => { pendingSearches.delete(id); reject(new Error('Pencarian terlalu lama.')); }, 20000);
      pendingSearches.set(id, { resolve, reject, timer });
      worker.postMessage({ id, version, file, query, mode });
    });
  }

  function option(value, label) {
    const item = document.createElement('option');
    item.value = value;
    item.textContent = label;
    return item;
  }
  function status(message) { ui.connectionStatus.textContent = message; }
  function showError(node, error) { node.textContent = error instanceof Error ? error.message : String(error); }
  function clear(node) { node.replaceChildren(); }
  function title(bookId) { return state.books.find((book) => book.id === bookId)?.name || bookId; }
  async function cacheForOffline(path, response) {
    if (!('caches' in window)) return;
    try { await (await caches.open('alkitab-reader-v2')).put(path, response.clone()); }
    catch { /* Storage quota or private browsing can disable caching. */ }
  }

  function remoteApi(base) {
    const request = async (path, query = {}) => {
      const url = new URL(`v1/${path}`, `${base}/`);
      for (const [key, value] of Object.entries(query)) {
        if (value !== undefined && value !== '') url.searchParams.set(key, String(value));
      }
      const response = await fetch(url, { signal: AbortSignal.timeout(12000) });
      if (!response.ok) {
        const payload = await response.json().catch(() => ({}));
        throw new Error(payload.error || `API mengembalikan HTTP ${response.status}`);
      }
      return response.json();
    };
    return {
      translations: () => request('translations'),
      coverage: (version) => request(`${encodeURIComponent(version)}/coverage`),
      books: (version) => request(`${encodeURIComponent(version)}/books`, { locale: 'id' }),
      chapter: (version, book, chapter) => request(`${encodeURIComponent(version)}/${encodeURIComponent(book)}/${chapter}`),
      search: (version, q, mode) => request('search', { version, q, mode, limit: 30 }),
      plans: () => request('plans'),
      planDate: (id, date, start) => request(`plans/${encodeURIComponent(id)}/dates/${encodeURIComponent(date)}`, { start }),
    };
  }

  function sampleApi(data) {
    const books = data.books;
    const flattened = books.flatMap((book) => book.chapter_data.map((chapter) => ({ book: book.id, chapter: chapter.number })));
    const findChapter = (book, number) => books.find((item) => item.id === book)?.chapter_data.find((ch) => ch.number === number);
    const countVerses = (chapter) => chapter.verses.reduce((n, verse) => n + (verse.type === 'content' ? (verse.to || verse.verse) - verse.verse + 1 : 0), 0);
    return {
      translations: async () => ({ translations: [{ ...data.translation, origin: 'local', capabilities: ['chapter', 'corpus'] }] }),
      coverage: async () => ({ known: true, origin: 'local', books: books.map((book) => ({ book: book.id, chapters: book.chapter_data.map((ch) => ch.number), verses: book.chapter_data.reduce((n, ch) => n + countVerses(ch), 0) })), chapter_count: flattened.length, verse_count: flattened.reduce((n, item) => n + countVerses(findChapter(item.book, item.chapter)), 0) }),
      books: async () => ({ books }),
      chapter: async (version, book, number) => {
        const ch = findChapter(book, number);
        if (!ch) throw new Error('Pasal ini tidak tersedia dalam sampel.');
        const at = flattened.findIndex((item) => item.book === book && item.chapter === number);
        const pointer = (item) => item && ({ book: item.book, chapter: item.chapter, verse: 1 });
        return { version, book, chapter: number, verses: ch.verses, prev: pointer(flattened[at - 1]), next: pointer(flattened[at + 1]) };
      },
      search: async (version, q, mode) => {
        const terms = q.toLowerCase().trim().split(/\s+/);
        const hits = [];
        for (const book of books) for (const chapter of book.chapter_data) for (const verse of chapter.verses) {
          if (verse.type !== 'content' || verse.alias_of) continue;
          const text = verse.content.toLowerCase();
          const count = terms.filter((term) => text.includes(term)).length;
          const phrase = text.includes(q.toLowerCase().trim());
          if ((mode === 'phrase' && !phrase) || (mode === 'all' && count !== terms.length) || (mode === 'any' && !count)) continue;
          hits.push({ version, book: book.id, chapter: chapter.number, verse, score: count + (phrase ? 10 : 0) });
        }
        hits.sort((a, b) => b.score - a.score);
        return { hits: hits.slice(0, 30), total: hits.length, offset: 0 };
      },
      plans: async () => ({ plans: [] }),
    };
  }

  function pagesApi(catalog) {
    const allowed = new Map(catalog.translations.map((item) => [item.id, item.file]));
    const cache = new Map();
    const edition = async (version) => {
      if (!allowed.has(version)) throw new Error('Terjemahan tidak tersedia di Pages.');
      if (!cache.has(version)) {
        const path = `reader-data/${encodeURIComponent(allowed.get(version))}`;
        cache.set(version, fetch(path)
          .then(async (response) => {
            if (!response.ok) throw new Error(`Data ${version} tidak dapat dimuat.`);
            await cacheForOffline(path, response);
            return response.json();
          }).catch((error) => { cache.delete(version); throw error; }));
      }
      return cache.get(version);
    };
    const local = async (version) => sampleApi(await edition(version));
    return {
      translations: async () => ({ translations: catalog.translations }),
      coverage: async (version) => (await local(version)).coverage(),
      books: async (version) => (await local(version)).books(),
      chapter: async (version, book, number) => (await local(version)).chapter(version, book, number),
      search: async (version, q, mode) => {
        try { return await searchInWorker(version, allowed.get(version), q, mode); }
        catch { return (await local(version)).search(version, q, mode); }
      },
      plans: async () => ({ plans: READING_PLANS }),
      planDate: async (id, date, start) => planDateForBooks(state.books, id, date, start),
    };
  }

  function sameRef(a, b) {
    return a.version === b.version && a.book === b.book && a.chapter === b.chapter && a.verse === b.verse;
  }
  function saveBookmarks() {
    try { localStorage.setItem('alkitab-api-bookmarks', JSON.stringify(state.bookmarks)); } catch { /* Storage may be unavailable. */ }
  }
  function renderBookmarks() {
    clear(ui.bookmarkResults);
    if (!state.bookmarks.length) { ui.bookmarkResults.textContent = 'Belum ada ayat tersimpan.'; return; }
    for (const ref of state.bookmarks) {
      const button = document.createElement('button');
      button.type = 'button'; button.className = 'result';
      button.textContent = `${ref.version} · ${ref.book} ${ref.chapter}:${ref.verse}`;
      button.addEventListener('click', async () => {
        if (!state.translations.some((item) => item.id === ref.version)) {
          status('Terjemahan penanda ini belum tersedia pada sumber data yang dipilih.');
          return;
        }
        if (ui.version.value !== ref.version) {
          ui.version.value = ref.version;
          await selectVersion(ref.book, ref.chapter);
        }
        await openChapter(ref.book, ref.chapter, ref.verse);
      });
      ui.bookmarkResults.append(button);
    }
  }
  function toggleBookmark(ref) {
    const index = state.bookmarks.findIndex((item) => sameRef(item, ref));
    if (index >= 0) state.bookmarks.splice(index, 1);
    else state.bookmarks.unshift(ref);
    state.bookmarks = state.bookmarks.slice(0, 100);
    saveBookmarks(); renderBookmarks();
  }
  async function copyVerseLink(book, chapter, verse) {
    const url = new URL(location.href);
    url.searchParams.set('version', ui.version.value);
    url.searchParams.set('book', book);
    url.searchParams.set('chapter', String(chapter));
    url.searchParams.set('verse', String(verse));
    history.replaceState(null, '', url);
    try {
      await navigator.clipboard.writeText(url.href);
      status('Tautan ayat disalin.');
    } catch { status('Tautan ayat tersedia di alamat halaman.'); }
  }

  function renderTranslation() {
    clear(ui.translationInfo);
    const translation = state.translations.find((item) => item.id === ui.version.value);
    if (!translation) return;
    const parts = [translation.name];
    if (translation.license) parts.push(`Lisensi: ${translation.license}`);
    if (translation.review_status) parts.push(translation.review_status);
    if (translation.review_counts && Object.keys(translation.review_counts).length) {
      parts.push(`Status tinjauan: ${Object.entries(translation.review_counts).map(([key, value]) => `${key} ${value}`).join(', ')}`);
    }
    if (translation.source_commit) parts.push(`Sumber ${translation.source_commit.slice(0, 10)}`);
    if (translation.generated_at) parts.push(`Dibuat ${translation.generated_at}`);
    if (state.coverage) parts.push(state.coverage.known
      ? `${state.coverage.chapter_count} pasal dan ${state.coverage.verse_count} ayat tersedia`
      : 'Cakupan proxy belum dapat dipastikan');
    ui.translationInfo.append(document.createTextNode(parts.join(' · ')));
    if (translation.source_url) {
      try {
        const url = new URL(translation.source_url);
        if (url.protocol === 'https:') {
          const link = document.createElement('a');
          link.href = url.href; link.target = '_blank'; link.rel = 'noopener'; link.textContent = ' Sumber ↗';
          ui.translationInfo.append(link);
        }
      } catch { /* Ignore invalid source URLs supplied by BYOD. */ }
    }
  }

  function renderVerses(chapter) {
    clear(ui.verses);
    ui.chapterLabel.textContent = `${title(chapter.book)} ${chapter.chapter}`;
    ui.prev.disabled = !chapter.prev;
    ui.next.disabled = !chapter.next;
    for (const verse of chapter.verses || []) {
      const item = document.createElement('div');
      item.className = `verse ${verse.type || 'content'}`;
      if (!verse.type || verse.type === 'content') item.id = `verse-${verse.verse}`;
      if (verse.type !== 'title') {
        const number = document.createElement(verse.type === 'content' ? 'button' : 'span');
        number.className = verse.type === 'content' ? 'verse-link' : 'number';
        number.textContent = verse.to ? `${verse.verse}–${verse.to}` : String(verse.verse);
        if (verse.type === 'content') {
          number.type = 'button';
          number.title = 'Salin tautan ayat';
          number.addEventListener('click', () => copyVerseLink(chapter.book, chapter.chapter, verse.verse));
        }
        item.append(number);
      }
      const content = document.createElement('span');
      content.className = 'text';
      content.textContent = verse.content;
      if (verse.alias_of) {
        const alias = document.createElement('span');
        alias.className = 'alias';
        alias.textContent = `Teks gabungan dari ${verse.alias_of.book} ${verse.alias_of.chapter}:${verse.alias_of.verse}`;
        content.append(alias);
      }
      item.append(content);
      if (verse.type === 'content' && !verse.alias_of) {
        const mark = document.createElement('button');
        mark.type = 'button'; mark.className = 'bookmark-toggle';
        const ref = { version: ui.version.value, book: chapter.book, chapter: chapter.chapter, verse: verse.verse };
        mark.textContent = state.bookmarks.some((saved) => sameRef(saved, ref)) ? '★' : '☆';
        mark.setAttribute('aria-label', `Simpan ayat ${title(chapter.book)} ${chapter.chapter}:${verse.verse}`);
        mark.addEventListener('click', () => { toggleBookmark(ref); renderVerses(chapter); });
        item.append(mark);
      }
      ui.verses.append(item);
    }
    if (!chapter.verses?.length) ui.verses.textContent = 'Pasal ini kosong.';
  }

  function configureComparison() {
    const choices = state.translations.filter((item) => item.id.startsWith('owb-id-') && item.id !== ui.version.value);
    const preferred = ui.compareSelect.value;
    clear(ui.compareSelect);
    for (const item of choices) ui.compareSelect.append(option(item.id, item.name));
    ui.compareSelect.value = choices.some((item) => item.id === preferred) ? preferred : choices[0]?.id || '';
    ui.comparisonPanel.hidden = choices.length === 0;
    if (choices.length === 0) { clear(ui.compareLeft); clear(ui.compareRight); ui.compareStatus.textContent = ''; }
  }

  function fillComparison(node, verses) {
    clear(node);
    for (const verse of verses || []) {
      const row = document.createElement('div');
      row.className = `compare-verse ${verse.type || 'content'}`;
      if (verse.type !== 'title') {
        const number = document.createElement('span');
        number.className = 'number';
        number.textContent = verse.to ? `${verse.verse}–${verse.to}` : String(verse.verse);
        row.append(number);
      }
      const content = document.createElement('span');
      content.textContent = verse.content;
      row.append(content); node.append(row);
    }
  }

  async function renderComparison() {
    const request = ++compareRequest;
    if (ui.comparisonPanel.hidden || !state.current || !ui.compareSelect.value) return;
    ui.compareStatus.textContent = 'Memuat perbandingan…';
    try {
      const current = state.current;
      const other = await state.api.chapter(ui.compareSelect.value, current.book, current.chapter);
      if (request !== compareRequest || state.current !== current) return;
      ui.compareLeftTitle.textContent = state.translations.find((item) => item.id === ui.version.value)?.name || ui.version.value;
      ui.compareRightTitle.textContent = state.translations.find((item) => item.id === ui.compareSelect.value)?.name || ui.compareSelect.value;
      fillComparison(ui.compareLeft, current.verses);
      fillComparison(ui.compareRight, other.verses);
      ui.compareStatus.textContent = `${title(current.book)} ${current.chapter} dalam dua edisi.`;
    } catch (error) { if (request === compareRequest) showError(ui.compareStatus, error); }
  }

  async function openChapter(book = ui.book.value, number = Number(ui.chapter.value), verse = 0) {
    try {
      const chapter = await state.api.chapter(ui.version.value, book, number);
      state.current = chapter;
      ui.book.value = book;
      fillChapters(number);
      renderVerses(chapter);
      renderComparison();
      const url = new URL(location.href);
      url.searchParams.set('version', ui.version.value);
      url.searchParams.set('book', book);
      url.searchParams.set('chapter', String(number));
      if (verse) url.searchParams.set('verse', String(verse));
      else url.searchParams.delete('verse');
      history.replaceState(null, '', url);
      if (verse) {
        const target = chapter.verses.find((item) => item.verse <= verse && (item.to || item.verse) >= verse);
        document.getElementById(`verse-${target?.verse || verse}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    } catch (error) {
      clear(ui.verses);
      showError(ui.verses, error);
    }
  }

  function fillChapters(selected = 1) {
    const book = state.books.find((item) => item.id === ui.book.value);
    clear(ui.chapter);
    for (let number = 1; number <= (book?.chapters || 0); number++) ui.chapter.append(option(String(number), String(number)));
    ui.chapter.value = String(selected);
  }

  async function selectVersion(preferredBook, preferredChapter) {
    try {
      const version = ui.version.value;
      const [bookResponse, coverage] = await Promise.all([state.api.books(version), state.api.coverage(version)]);
      state.books = bookResponse.books;
      state.coverage = coverage;
      clear(ui.book);
      for (const book of state.books) ui.book.append(option(book.id, book.name));
      ui.book.value = state.books.some((item) => item.id === preferredBook) ? preferredBook : state.books[0]?.id || '';
      fillChapters(preferredChapter || 1);
      renderTranslation();
      configureComparison();
      if (ui.book.value) await openChapter(ui.book.value, Number(ui.chapter.value));
      else ui.verses.textContent = 'Belum ada kitab pada terjemahan ini.';
    } catch (error) { showError(ui.verses, error); throw error; }
  }

  async function activate(api, mode, message) {
    const response = await api.translations();
    if (!response.translations?.length) throw new Error('API belum memiliki terjemahan.');
    state.api = api; state.mode = mode; state.translations = response.translations;
    ui.sourceBadge.textContent = mode === 'pages' ? 'Data lengkap · Pages' : mode === 'remote' ? 'API terhubung' : 'Sampel bawaan';
    status(message);
    clear(ui.version);
    for (const translation of state.translations) ui.version.append(option(translation.id, translation.name));
    const params = new URLSearchParams(location.search);
    const requested = params.get('version');
    ui.version.value = state.translations.some((item) => item.id === requested) ? requested
      : (state.translations.find((item) => item.id === 'owb-id-l') || state.translations[0]).id;
    await selectVersion(params.get('book'), Number(params.get('chapter')) || 1);
    if (params.get('verse')) await openChapter(ui.book.value, Number(ui.chapter.value), Number(params.get('verse')));
    clear(ui.plan);
    const { plans } = await api.plans();
    for (const plan of plans) ui.plan.append(option(plan.id, plan.name));
    const available = plans.length > 0;
    for (const element of ui.planForm.elements) element.disabled = !available;
    ui.planSummary.textContent = available ? '' : 'Rencana baca memerlukan terjemahan lengkap.';
    clear(ui.planResults);
    clear(ui.searchResults);
    ui.searchSummary.textContent = '';
    renderBookmarks();
  }

  async function useSample(message = 'Sampel domain publik aktif: 3 Yohanes dan Filemon.') {
    const response = await fetch('reader-sample.json');
    if (!response.ok) throw new Error('Sampel tidak dapat dimuat.');
    await activate(sampleApi(await response.json()), 'sample', message);
  }

  async function usePages() {
    const response = await fetch('reader-data/catalog.json', { cache: 'no-store' });
    if (!response.ok) throw new Error('Data Pages belum tersedia.');
    await cacheForOffline('reader-data/catalog.json', response);
    const catalog = await response.json();
    await activate(pagesApi(catalog), 'pages', 'Teks lengkap OWB tersedia. Edisi yang dibuka tersimpan untuk akses offline.');
  }

  ui.connectionForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    const raw = ui.apiUrl.value.trim();
    try {
      const url = new URL(raw);
      if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) throw new Error('Gunakan URL HTTP atau HTTPS tanpa kredensial.');
      const base = url.href.replace(/\/$/, '');
      status('Menghubungkan…');
      await activate(remoteApi(base), 'remote', `Terhubung ke ${base}`);
      try { localStorage.setItem('alkitab-api-reader-url', base); } catch { /* Storage may be unavailable. */ }
    } catch (error) { status(`Tidak terhubung: ${error.message}`); }
  });
  ui.sampleButton.addEventListener('click', async () => {
    try { localStorage.removeItem('alkitab-api-reader-url'); } catch { /* Storage may be unavailable. */ }
    ui.apiUrl.value = '';
    try { await usePages(); } catch { await useSample(); }
  });
  ui.version.addEventListener('change', () => selectVersion().catch(() => {}));
  ui.book.addEventListener('change', () => { fillChapters(); openChapter(); });
  ui.chapter.addEventListener('change', () => openChapter());
  ui.compareSelect.addEventListener('change', () => renderComparison());
  ui.exportBookmarks.addEventListener('click', () => {
    if (!state.bookmarks.length) { status('Belum ada penanda ayat untuk diekspor.'); return; }
    const blob = new Blob([exportBookmarks(state.bookmarks)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url; link.download = 'alkitab-api-bookmarks.json';
    document.body.append(link); link.click(); link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    status(`${state.bookmarks.length} penanda ayat diekspor.`);
  });
  ui.importBookmarks.addEventListener('change', async () => {
    const file = ui.importBookmarks.files?.[0];
    if (!file) return;
    try {
      if (file.size > 131072) throw new Error('Berkas penanda ayat terlalu besar.');
      const imported = importBookmarks(await file.text());
      state.bookmarks = normalizeBookmarks([...imported, ...state.bookmarks]);
      saveBookmarks(); renderBookmarks();
      if (state.current) renderVerses(state.current);
      status(`${imported.length} penanda ayat diimpor; ${state.bookmarks.length} tersimpan.`);
    } catch (error) { status(`Impor gagal: ${error.message}`); }
    ui.importBookmarks.value = '';
  });
  ui.prev.addEventListener('click', () => state.current?.prev && openChapter(state.current.prev.book, state.current.prev.chapter));
  ui.next.addEventListener('click', () => state.current?.next && openChapter(state.current.next.book, state.current.next.chapter));
  let fontSize = 17;
  try { fontSize = Number(localStorage.getItem('alkitab-api-font-size')) || 17; } catch { /* Storage may be unavailable. */ }
  fontSize = Math.min(26, Math.max(14, fontSize));
  document.documentElement.style.setProperty('--verse-size', `${fontSize}px`);
  for (const [button, delta] of [[ui.fontSmaller, -1], [ui.fontLarger, 1]]) {
    button.addEventListener('click', () => {
      fontSize = Math.min(26, Math.max(14, fontSize + delta));
      document.documentElement.style.setProperty('--verse-size', `${fontSize}px`);
      try { localStorage.setItem('alkitab-api-font-size', String(fontSize)); } catch { /* Storage may be unavailable. */ }
    });
  }

  ui.searchForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    const request = ++searchRequest;
    clear(ui.searchResults);
    ui.searchSummary.textContent = 'Mencari…';
    try {
      const result = await state.api.search(ui.version.value, ui.searchQuery.value.trim(), ui.searchMode.value);
      if (request !== searchRequest) return;
      ui.searchSummary.textContent = `${result.total} hasil${result.total > result.hits.length ? ` · ${result.hits.length} ditampilkan` : ''}`;
      for (const hit of result.hits) {
        const button = document.createElement('button');
        button.className = 'result'; button.type = 'button';
        const label = document.createElement('strong');
        label.textContent = `${hit.book} ${hit.chapter}:${hit.verse.verse}${hit.verse.to ? `–${hit.verse.to}` : ''}`;
        const text = document.createElement('span'); text.textContent = hit.verse.content;
        button.append(label, text);
        button.addEventListener('click', () => openChapter(hit.book, hit.chapter, hit.verse.verse));
        ui.searchResults.append(button);
      }
    } catch (error) { if (request === searchRequest) showError(ui.searchSummary, error); }
  });

  ui.planForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    clear(ui.planResults);
    ui.planSummary.textContent = 'Memuat bacaan…';
    try {
      const day = await state.api.planDate(ui.plan.value, ui.planDate.value, ui.planStart.value);
      ui.planSummary.textContent = `Hari ${day.day} dari ${day.days} · ${day.readings.length} pasal`;
      for (const reading of day.readings) {
        const button = document.createElement('button');
        button.className = 'result'; button.type = 'button';
        const label = document.createElement('strong'); label.textContent = `${reading.book} ${reading.chapter}`;
        button.append(label);
        button.addEventListener('click', () => openChapter(reading.book, reading.chapter));
        ui.planResults.append(button);
      }
    } catch (error) { showError(ui.planSummary, error); }
  });

  const now = new Date();
  const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  ui.planDate.value = today;
  ui.planStart.value = today;
  try {
    const saved = JSON.parse(localStorage.getItem('alkitab-api-bookmarks') || '[]');
    state.bookmarks = normalizeBookmarks(saved);
  } catch { /* Invalid storage is ignored. */ }
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('reader-sw.js').catch(() => {});
  usePages().catch(() => useSample()).then(async () => {
    let saved;
    try { saved = localStorage.getItem('alkitab-api-reader-url'); } catch { /* Storage may be unavailable. */ }
    if (!saved) return;
    ui.apiUrl.value = saved;
    try { await activate(remoteApi(saved), 'remote', `Terhubung ke ${saved}`); }
    catch { status('API tersimpan belum dapat dihubungi. Sampel bawaan tetap aktif.'); }
  }).catch((error) => showError(ui.connectionStatus, error));
})();
