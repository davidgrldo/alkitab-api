# alkitab-api

[![CI](https://github.com/davidgrldo/alkitab-api/actions/workflows/ci.yml/badge.svg)](https://github.com/davidgrldo/alkitab-api/actions/workflows/ci.yml)
[![Latest release](https://img.shields.io/github/v/release/davidgrldo/alkitab-api?label=release)](https://github.com/davidgrldo/alkitab-api/releases/latest)
[![npm](https://img.shields.io/npm/v/%40davidgrldo%2Falkitab-api?label=npm)](https://www.npmjs.com/package/@davidgrldo/alkitab-api)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

> **One engine, many sources.** A Go Bible API with public-domain data, your own translations at runtime, and an optional live proxy.

**One binary · No database · No copyrighted text in the repository**

| I want to… | Start here |
| :--- | :--- |
| 📖 **Read now** | [Open the Indonesian reader](https://davidgrldo.github.io/alkitab-api/reader.html) or jump to [John 3:16](https://davidgrldo.github.io/alkitab-api/reader.html?version=owb-id-l&book=john&chapter=3&verse=16). The reader works on GitHub Pages without a server. |
| ⚡ **Run the API** | [Choose a quick start](#run-the-api) and [try an endpoint](#try-the-endpoints). |
| 🧩 **Build an app** | [Use the TypeScript SDK](#typescript-sdk), [Go library](#go-library), or [OpenAPI contract](openapi.yaml). |
| 📚 **Add a translation** | [Install the Indonesian CC0 editions](#indonesian-cc0-editions) or [bring your own data](#bring-your-own-data). |

<details>
<summary><strong>What is available without setup?</strong></summary>

- The [Pages reader](https://davidgrldo.github.io/alkitab-api/reader.html) serves three complete Indonesian Open Word Bible editions. It includes search, edition comparison, reading plans, offline caching, and local bookmarks.
- The Go API starts with a small public-domain KJV sample: 3 John and Philemon. Install a full corpus to query all books.
- GitHub Pages serves static files. The dynamic Go API needs a separate running server.

</details>

## Run the API

Pick one route. The API listens on `http://localhost:3000` by default.

<details open>
<summary><strong>Go — fastest local start</strong></summary>

```bash
go run ./cmd/alkitab-api
```

In another terminal:

```bash
curl http://localhost:3000/v1/kjv/3john/1/4
```

The embedded KJV sample is ready immediately. [See the example response](#example-response).

</details>

<details>
<summary><strong>Full KJV — one command with Docker Compose</strong></summary>

Requires Docker Compose and curl:

```bash
./scripts/run-full-kjv.sh
curl http://localhost:3000/v1/kjv/john/3/16
```

The script downloads the public-domain `kjv.json` release asset into the ignored `data/` directory and starts [`compose.yaml`](compose.yaml). Run it again to reuse the file; add `-d` to run in the background.

</details>

<details>
<summary><strong>Container — use the published image</strong></summary>

```bash
docker run -p 3000:3000 ghcr.io/davidgrldo/alkitab-api:latest
# Build your own: docker build -t alkitab-api . && docker run -p 3000:3000 alkitab-api
```

The image starts with the embedded sample. Mount a data directory and set `ALKITAB_DATA_DIR` for more translations.

</details>

<details>
<summary><strong>Indonesian OWB — all 66 books in three styles</strong></summary>

Python 3 is required to fetch and validate the current CC0 exports:

```bash
for edition in l b r; do python3 scripts/install_owb_id.py --edition "$edition"; done
ALKITAB_DATA_DIR=./data go run ./cmd/alkitab-api
curl http://localhost:3000/v1/owb-id-l/john/3/16
```

`l` = Harfiah, `b` = Seimbang, `r` = Mudah Dibaca. [Read the source and review-status notes](#indonesian-cc0-editions).

</details>

### Example response

<details>
<summary><strong>Show the sample response</strong></summary>

```json
{
  "version": "kjv",
  "book": "3john",
  "chapter": 1,
  "verses": [
    {
      "verse": 4,
      "content": "I have no greater joy than to hear that my children walk in truth.",
      "type": "content",
      "order": 0
    }
  ]
}
```

</details>

`GET /healthz` returns `ok`. `GET /readyz` returns `ok` when a translation is loaded. The server handles SIGINT/SIGTERM gracefully.

## Try the endpoints

Once the API is running, copy a request or click its localhost link:

| Task | Request |
| :--- | :--- |
| Discover available versions | [`/v1/translations`](http://localhost:3000/v1/translations) |
| Read a verse | [`/v1/kjv/3john/1/4`](http://localhost:3000/v1/kjv/3john/1/4) |
| Read a range | [`/v1/kjv/3john/1/4-6`](http://localhost:3000/v1/kjv/3john/1/4-6) |
| Search the sample | [`/v1/search?version=kjv&q=truth&limit=2`](http://localhost:3000/v1/search?version=kjv&q=truth&limit=2) |
| Get a reading plan | [`/v1/plans/bible-365/days/1`](http://localhost:3000/v1/plans/bible-365/days/1) |
| Check loaded coverage | [`/v1/kjv/coverage`](http://localhost:3000/v1/kjv/coverage) |

<details>
<summary><strong>Explore the full endpoint list and search options</strong></summary>

| Method | Path | What it does |
| :--- | :--- | :--- |
| GET | `/v1` | Discovery document |
| GET | `/v1/translations` | Versions, origin, and capabilities |
| GET | `/v1/{version}/coverage` | Loaded chapter and verse counts; `known=false` for a live proxy |
| GET | `/v1/{version}/books` | Books and chapter counts; `?locale=id` for Indonesian names |
| GET | `/v1/{version}/{book}/{chapter}` | Chapter, `prev`/`next`, `ETag`, optional `?also=tb,bis` |
| GET | `/v1/{version}/{book}/{chapter}/{verse}` | Verse, range (`16-18`), or list (`16,17`); navigation, `ETag`, `?also=` |
| GET | `/v1/passage?version=&q=` | Human references, including `Yohanes 3:16` and cross-chapter ranges |
| GET | `/v1/search?q=&version=&limit=` | Indexed local-corpus search, snippets, ranking, filtering, pagination |
| GET | `/v1/daily?version=` | Deterministic daily verse; optional date, timezone, book, testament |
| GET | `/v1/random?version=` | Random verse; optional seed, book, testament |
| GET | `/v1/plans` | 90/365-day Bible plans and 30-day New Testament plan |
| GET | `/v1/plans/{id}/days/{day}` | Chapter assignments for a plan day |
| GET | `/v1/plans/{id}/dates/{date}?start=YYYY-MM-DD` | Assignment for a calendar date |
| GET | `/metrics` | Plain-text request and rate-limit counters |

Search defaults to substring matching. Add `mode=phrase`, `mode=all`, or `mode=any` for ranked matching; `whole=1` for whole words; `normalize=1` for common historical Malay spellings (`oe`, `tj`, `dj`, `nj`, `sj`). Filter with `book` or `testament`, and page with `offset` and `limit` (default 50, max 200). Titles are excluded. A proxy-only translation returns `501` for corpus operations such as search.

`{book}` accepts an ID (`gen`), English name (`Genesis`), or Indonesian name (`Kejadian`), case-insensitively. Errors use `400` for malformed input, `404` for missing data, `501` for unsupported operations, and `502` for a scrape upstream failure. Search and comparison queries are capped at 200 bytes and three additional versions respectively.

For exact request and response schemas, see [`openapi.yaml`](openapi.yaml).

</details>

## Add data and build apps

### Indonesian CC0 editions

[Open Word Bible](https://openwordbible.org/id/download/) offers complete Indonesian Harfiah (`owb-id-l`), Seimbang (`owb-id-b`), and Mudah Dibaca (`owb-id-r`) editions under CC0. Its publisher says AI-assisted sentences remain drafts until reviewed. The installer includes the licence, source commit, and review counts in translation metadata.

The installer validates each export's edition, licence, numbering, and completeness before writing `data/owb-id-<edition>.json`. Use `--archive path/to/zip` for a previously downloaded export or `--output` for a different path. Upstream wording and review status can change over time.

Combined verses stay one text unit. A `to` field marks a range; `holds` marks references across chapters. A cross-chapter reference has `alias_of` pointing to its original unit and is excluded from search and daily/random sampling to avoid duplicate hits.

### Bring your own data

A complete public-domain KJV file is available from the [v0.2.0 release](https://github.com/davidgrldo/alkitab-api/releases/tag/v0.2.0). Load it with:

```bash
mkdir -p data
curl -L -o data/kjv.json https://github.com/davidgrldo/alkitab-api/releases/download/v0.2.0/kjv.json
ALKITAB_DATA_DIR=./data go run ./cmd/alkitab-api
```

Each JSON file in `ALKITAB_DATA_DIR` is a translation. A runtime file with the same ID overrides the embedded sample. The loader checks metadata, canonical book IDs, chapter completeness, unique verses, verse types, and nonempty content at startup.

<details>
<summary><strong>Convert an existing JSON, USFM, OSIS, or CSV source</strong></summary>

`cmd/alkitab-convert` accepts common array-of-books JSON (for example, [thiagobodruk/bible](https://github.com/thiagobodruk/bible)) and auto-detects JSON, USFM, OSIS, or CSV:

```bash
go run ./cmd/alkitab-convert -id kjv -name "King James Version" -lang en en_kjv.json > kjv.json
```

Use `-format usfm|osis|csv` to choose a format, `-out csv` to emit CSV, `-name-locale id` for Indonesian book names, and `-validate` to check canonical chapter counts. USFM footnotes and OSIS notes become `type=note` verses.

</details>

<details>
<summary><strong>See the BYOD JSON shape</strong></summary>

```json
{
  "translation": { "id": "kjv", "name": "King James Version", "language": "en" },
  "books": [{
    "id": "3john", "name": "3 John", "abbr": "3John",
    "testament": "NT", "chapters": 1,
    "chapter_data": [{
      "number": 1,
      "verses": [{ "verse": 1, "type": "content", "content": "..." }]
    }]
  }]
}
```

</details>

### TypeScript SDK

```bash
npm install @davidgrldo/alkitab-api
```

```ts
import { AlkitabClient } from "@davidgrldo/alkitab-api";

const api = new AlkitabClient("http://localhost:3000");
const { hits } = await api.search({ version: "kjv", q: "truth", mode: "all" });
const coverage = await api.coverage("kjv");
```

See the [SDK documentation](sdk/typescript/README.md). The SDK calls a running Go server; the Pages reader uses static data in the browser.

### Go library

```bash
go get github.com/davidgrldo/alkitab-api
```

<details>
<summary><strong>Show a Go example</strong></summary>

```go
package main

import (
    "fmt"
    "github.com/davidgrldo/alkitab-api/bible"
    "github.com/davidgrldo/alkitab-api/local"
)

func main() {
    src, err := local.New("") // Embedded sample; pass a data directory for BYOD.
    if err != nil { panic(err) }
    ch, err := bible.New(src).Chapter("kjv", "3john", 1)
    if err != nil { panic(err) }
    fmt.Println(ch.Verses[3].Content)
}
```

Compose sources with `bible.NewChain(local, scrape)`. The engine checks the `bible.Corpus` capability before using search, daily, or random sampling.

</details>

## How it works

```mermaid
flowchart LR
    Reader[GitHub Pages reader] --> Static[Static OWB CC0 data]
    Client[HTTP or SDK client] --> Server[Go HTTP server]
    Server --> Engine[Bible engine]
    Engine --> Local[Local sample and BYOD]
    Engine -. opt in .-> Proxy[Live scrape proxy]
```

- **`local`** reads embedded JSON and files in `ALKITAB_DATA_DIR`. Its in-memory corpus supports search, daily verses, and random verses; reading plans are stateless.
- **`scrape`** is an opt-in runtime proxy for `alkitab.mobi` with a timeout, body cap, throttling, and self-identification. It can serve `tb`, `tl`, `bis`, `vmd`, `tsi`, `ayt`, `ende`, `jawa`, and `sunda`; corpus-only operations return `501`.
- **`Chain`** checks `local` first, then `scrape` when a version is missing. The HTTP layer depends on the engine, which depends on source interfaces.

<details>
<summary><strong>Configuration and operations</strong></summary>

| Variable | Default | Purpose |
| :--- | :--- | :--- |
| `ALKITAB_PORT` | `3000` | Listen port unless `ALKITAB_LISTEN` is set |
| `ALKITAB_LISTEN` | *(none)* | Full address, for example `127.0.0.1:3000` |
| `ALKITAB_DATA_DIR` | *(none)* | Additional translation files |
| `ALKITAB_SCRAPE` | `0` | Set to `1` to enable the proxy |
| `ALKITAB_BASE_URL` | `https://alkitab.mobi` | Proxy upstream |
| `ALKITAB_CORS_ORIGIN` | `*` | Browser origin; one exact origin or empty to disable CORS |
| `ALKITAB_RATE_LIMIT_RPS` | `0` | Optional process-wide requests/second limit; burst is twice this value |

For a separately hosted public Go API, configure `ALKITAB_RATE_LIMIT_RPS` and monitor `/metrics`. A concurrent request test and `go test ./internal/server -run '^$' -bench BenchmarkSearch -benchmem` provide a load baseline.

</details>

<details>
<summary><strong>How the Pages data is reviewed and rolled back</strong></summary>

The [Pages workflow](.github/workflows/pages.yml) checks new OWB exports weekly. When data changes, it uploads a candidate artifact and opens an issue with changed verse units, source commits, and review counts. The published data remains in place until someone runs the workflow manually with `approve_sha` set to the candidate catalog hash in the issue.

Approval saves the previous corpus as an `owb-snapshot-...` release before deploying. To restore it, run the workflow with `rollback_tag` set to that snapshot tag. The `snapshot_current` input archives the current data. A site-code push keeps using published data while a new candidate awaits approval.

</details>

## Text rights and project links

This repository distributes **no copyrighted text**. The embedded KJV sample is public domain. Copyrighted translations such as *Terjemahan Baru* (TB) © LAI 1974 are not included. Access them through the opt-in live proxy or supply your own data with appropriate rights.

[Reader](https://davidgrldo.github.io/alkitab-api/reader.html) · [Microsite](https://davidgrldo.github.io/alkitab-api/) · [OpenAPI](openapi.yaml) · [Releases](https://github.com/davidgrldo/alkitab-api/releases) · [Contributing](CONTRIBUTING.md) · [MIT license](LICENSE)
