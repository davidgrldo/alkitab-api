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
  };
  const state = { api: null, translations: [], books: [], coverage: null, current: null, sample: true };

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
    return {
      translations: async () => ({ translations: [{ ...data.translation, origin: 'local', capabilities: ['chapter', 'corpus'] }] }),
      coverage: async () => ({ known: true, origin: 'local', books: books.map((book) => ({ book: book.id, chapters: book.chapter_data.map((ch) => ch.number), verses: book.chapter_data.reduce((n, ch) => n + ch.verses.filter((v) => v.type === 'content').length, 0) })), chapter_count: flattened.length, verse_count: flattened.reduce((n, item) => n + findChapter(item.book, item.chapter).verses.filter((v) => v.type === 'content').length, 0) }),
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
          if (verse.type !== 'content') continue;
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

  function renderTranslation() {
    clear(ui.translationInfo);
    const translation = state.translations.find((item) => item.id === ui.version.value);
    if (!translation) return;
    const parts = [translation.name];
    if (translation.license) parts.push(`Lisensi: ${translation.license}`);
    if (translation.review_status) parts.push(translation.review_status);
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
        const number = document.createElement('span');
        number.className = 'number';
        number.textContent = verse.to ? `${verse.verse}–${verse.to}` : String(verse.verse);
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
      ui.verses.append(item);
    }
    if (!chapter.verses?.length) ui.verses.textContent = 'Pasal ini kosong.';
  }

  async function openChapter(book = ui.book.value, number = Number(ui.chapter.value), verse = 0) {
    try {
      const chapter = await state.api.chapter(ui.version.value, book, number);
      state.current = chapter;
      ui.book.value = book;
      fillChapters(number);
      renderVerses(chapter);
      const url = new URL(location.href);
      url.searchParams.set('version', ui.version.value);
      url.searchParams.set('book', book);
      url.searchParams.set('chapter', String(number));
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
      if (ui.book.value) await openChapter(ui.book.value, Number(ui.chapter.value));
      else ui.verses.textContent = 'Belum ada kitab pada terjemahan ini.';
    } catch (error) { showError(ui.verses, error); }
  }

  async function activate(api, isSample, message) {
    const response = await api.translations();
    if (!response.translations?.length) throw new Error('API belum memiliki terjemahan.');
    state.api = api; state.sample = isSample; state.translations = response.translations;
    ui.sourceBadge.textContent = isSample ? 'Sampel bawaan' : 'API terhubung';
    status(message);
    clear(ui.version);
    for (const translation of state.translations) ui.version.append(option(translation.id, translation.name));
    const params = new URLSearchParams(location.search);
    const requested = params.get('version');
    ui.version.value = state.translations.some((item) => item.id === requested) ? requested
      : (state.translations.find((item) => item.id === 'owb-id-l') || state.translations[0]).id;
    await selectVersion(params.get('book'), Number(params.get('chapter')) || 1);
    clear(ui.plan);
    const { plans } = await api.plans();
    for (const plan of plans) ui.plan.append(option(plan.id, plan.name));
    const available = !isSample && plans.length > 0;
    for (const element of ui.planForm.elements) element.disabled = !available;
    ui.planSummary.textContent = available ? '' : 'Hubungkan API untuk memakai rencana baca.';
    clear(ui.planResults);
    clear(ui.searchResults);
    ui.searchSummary.textContent = '';
  }

  async function useSample(message = 'Sampel domain publik aktif: 3 Yohanes dan Filemon.') {
    const response = await fetch('reader-sample.json');
    if (!response.ok) throw new Error('Sampel tidak dapat dimuat.');
    await activate(sampleApi(await response.json()), true, message);
  }

  ui.connectionForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    const raw = ui.apiUrl.value.trim();
    try {
      const url = new URL(raw);
      if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) throw new Error('Gunakan URL HTTP atau HTTPS tanpa kredensial.');
      const base = url.href.replace(/\/$/, '');
      status('Menghubungkan…');
      await activate(remoteApi(base), false, `Terhubung ke ${base}`);
      try { localStorage.setItem('alkitab-api-reader-url', base); } catch { /* Storage may be unavailable. */ }
    } catch (error) { status(`Tidak terhubung: ${error.message}`); }
  });
  ui.sampleButton.addEventListener('click', async () => {
    try { localStorage.removeItem('alkitab-api-reader-url'); } catch { /* Storage may be unavailable. */ }
    ui.apiUrl.value = '';
    try { await useSample(); } catch (error) { showError(ui.connectionStatus, error); }
  });
  ui.version.addEventListener('change', () => selectVersion());
  ui.book.addEventListener('change', () => { fillChapters(); openChapter(); });
  ui.chapter.addEventListener('change', () => openChapter());
  ui.prev.addEventListener('click', () => state.current?.prev && openChapter(state.current.prev.book, state.current.prev.chapter));
  ui.next.addEventListener('click', () => state.current?.next && openChapter(state.current.next.book, state.current.next.chapter));

  ui.searchForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    clear(ui.searchResults);
    ui.searchSummary.textContent = 'Mencari…';
    try {
      const result = await state.api.search(ui.version.value, ui.searchQuery.value.trim(), ui.searchMode.value);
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
    } catch (error) { showError(ui.searchSummary, error); }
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

  const today = new Date().toISOString().slice(0, 10);
  ui.planDate.value = today;
  ui.planStart.value = `${today.slice(0, 4)}-01-01`;
  useSample().then(async () => {
    let saved;
    try { saved = localStorage.getItem('alkitab-api-reader-url'); } catch { /* Storage may be unavailable. */ }
    if (!saved) return;
    ui.apiUrl.value = saved;
    try { await activate(remoteApi(saved), false, `Terhubung ke ${saved}`); }
    catch { status('API tersimpan belum dapat dihubungi. Sampel bawaan tetap aktif.'); }
  }).catch((error) => showError(ui.connectionStatus, error));
})();
