import { searchCorpus } from './reader-search-core.mjs';

const corpus = new Map();
self.addEventListener('message', async (event) => {
  const { id, version, file, query, mode } = event.data;
  try {
    if (!/^owb-id-[lbr]\.json$/.test(file)) throw new Error('Berkas pencarian tidak dikenal.');
    if (!corpus.has(version)) {
      corpus.set(version, fetch(`reader-data/${file}`).then((response) => {
        if (!response.ok) throw new Error(`Data ${version} tidak dapat dimuat.`);
        return response.json();
      }).catch((error) => { corpus.delete(version); throw error; }));
    }
    self.postMessage({ id, result: searchCorpus(await corpus.get(version), version, query, mode) });
  } catch (error) {
    self.postMessage({ id, error: error.message });
  }
});
