# alkitab-api

[![CI](https://github.com/davidgrldo/alkitab-api/actions/workflows/ci.yml/badge.svg)](https://github.com/davidgrldo/alkitab-api/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

> **One engine, many sources.** A Bible API in Go that treats copyright as an
> architecture problem — not an afterthought.

Most Bible translations, including the Indonesian *Terjemahan Baru*, are
copyrighted. This project responds by design instead of by ignoring it: the
engine ships only **public-domain text**, reads **your own data** at runtime,
and keeps access to copyrighted translations strictly **opt-in** — a live
proxy, never a redistribution.

One binary. No database. Zero copyrighted text in the repo.

```
HTTP ──▶ server ──▶ engine ──▶ Source
         net/http   cache ·    ├── local   default · embedded JSON + BYOD corpus
         REST       Chain      └── scrape  opt-in · runtime proxy, no redistribution

         transport ──▶ core ──▶ adapters — dependencies point inward
```

- **`local`** — JSON via `go:embed` plus anything you drop in a data
  directory. Carries the in-memory corpus that powers search/daily/random.
- **`scrape`** — a runtime proxy for `alkitab.mobi` (goquery, 10 s timeout,
  4 MiB body cap, throttled + self-identifying). Serves `tb`, `tl`, `bis`,
  `vmd`, `tsi`, `ayt`, `ende`, `jawa`, `sunda`. No corpus: search/daily/random
  honestly return `501`.
- **`Chain`** — tries `local` first, falls through to `scrape` when a version
  isn't found. Capability is checked by type assertion, not by hoping.

## Quick start

```bash
go run ./cmd/alkitab-api
# alkitab-api listening on :3000 (scrape=false)

curl localhost:3000/v1/kjv/3john/1/4
```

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

Works out of the box: a small **public-domain KJV sample** (3 John, Philemon)
is embedded. Full translations are yours to add — see [BYOD](#bring-your-own-data-byod).

For a full KJV in one step (requires Docker Compose and curl):

```bash
./scripts/run-full-kjv.sh
# then curl http://localhost:3000/v1/kjv/john/3/16
```

The script downloads the public-domain KJV release asset to the ignored
`data/kjv.json` file and starts the server using [`compose.yaml`](compose.yaml).
Run it again to reuse the downloaded file. Add `-d` to run in the background.

Prefer a container?

```bash
docker run -p 3000:3000 ghcr.io/davidgrldo/alkitab-api:latest
# or build locally: docker build -t alkitab-api . && docker run -p 3000:3000 alkitab-api
```

`GET /healthz` answers `ok` for liveness probes; `GET /readyz` answers `ok` when at least one translation is loaded. The server shuts down
gracefully on SIGINT/SIGTERM.

## Use as a library

The engine and adapters are importable — the HTTP server is just one consumer:

```bash
go get github.com/davidgrldo/alkitab-api
```

```go
package main

import (
	"fmt"

	"github.com/davidgrldo/alkitab-api/bible"
	"github.com/davidgrldo/alkitab-api/local"
)

func main() {
	src, err := local.New("") // "" = embedded public-domain sample; or your ALKITAB_DATA_DIR
	if err != nil {
		panic(err)
	}
	eng := bible.New(src)

	ch, _ := eng.Chapter("kjv", "3john", 1)
	fmt.Println(ch.Verses[3].Content) // I have no greater joy…
}
```

Compose sources with `bible.NewChain(local, scrape)` — the engine checks the
`bible.Corpus` capability by type assertion, so search/daily/random work
exactly when the active source can support them.

## Endpoints

| Method | Path | Description |
|---|---|---|
| GET | `/v1` | Discovery document (route list) |
| GET | `/v1/translations` | List translations with `origin` and `capabilities` |
| GET | `/v1/{version}/coverage` | Chapters and content-verse counts actually loaded; `known=false` for a live proxy |
| GET | `/v1/{version}/books` | Books, chapter counts, OT/NT; `?locale=id` for Indonesian names |
| GET | `/v1/{version}/{book}/{chapter}` | Whole chapter; `prev`/`next` pointers; `ETag` / `If-None-Match`; `?also=tb,bis` |
| GET | `/v1/{version}/{book}/{chapter}/{verse}` | Single verse, range (`4`, `16-18`), or comma list (`16,17`, `16-18,20`); verse-level `prev`/`next`; same `?also=` and `ETag` |
| GET | `/v1/passage?version=&q=` | Human reference (`3john 1:4-6`, `John 3:16,17`, `Yohanes 3:16`, `Matt 5:1-7:29`). Cross-chapter responses use `chapters` |
| GET | `/v1/search?q=&version=&limit=` | Indexed search over the local corpus. Hits include a `snippet` with `**match**`. Optional `book`, `testament`, `offset`, `whole=1`, `mode=phrase\|all\|any`, `normalize=1`. Default limit 50, max 200. Titles skipped. |
| GET | `/v1/daily?version=` | Deterministic per date & version. Optional `date=YYYY-MM-DD`, `tz=`, `book`, `testament`. Content verses only. |
| GET | `/v1/random?version=` | Random verse (`book` / `testament` optional). `seed=` for a deterministic pick. Content verses only. |
| GET | `/v1/plans` | Stateless reading plans: full Bible in 90/365 days or New Testament in 30 days |
| GET | `/v1/plans/{id}/days/{day}` | Book/chapter assignments for one plan day; text is fetched through chapter endpoints |
| GET | `/v1/plans/{id}/dates/{date}?start=YYYY-MM-DD` | Reading assignment for a calendar date, counted from the plan start date |
| GET | `/metrics` | Plain-text request and rate-limit counters for monitoring |

The default search behavior remains the original substring match. Set
`mode=phrase` for a contiguous phrase, `mode=all` for every query term, or
`mode=any` for at least one term. The new modes rank exact phrases first and
include a numeric `score`. `normalize=1` maps common historical Malay spellings
(`oe`, `tj`, `dj`, `nj`, `sj`) to modern forms on both sides of the comparison;
this is a convenience match, not a full linguistic transliteration.

Translation metadata may include `edition`, `source_url`, `license`, and
`review_status`. Check `/v1/{version}/coverage` before assuming a BYOD file is
complete: the embedded KJV sample has only two books. Proxy coverage is unknown
until chapters are fetched and is reported as `known=false`.

For example, search a loaded corpus with
`/v1/search?version=kjv&q=truth&limit=2`, or compare a verse with
`/v1/kjv/3john/1/4?also=tb` when the proxy is enabled. Search and comparison
queries are limited to 200 bytes and three extra versions respectively. A
proxy-only translation returns `501` for corpus operations such as search.

`{book}` accepts an id (`gen`), an English name (`Genesis`), or an Indonesian
name (`Kejadian`) — case-insensitive. Typed errors map to honest status codes:
`404` unknown, `400` malformed, `501` unsupported capability, `502` scrape upstream failure. Internal
messages never leak.

## Bring Your Own Data (BYOD)

**Want a full Bible right away?** A complete public-domain KJV (66 books,
31,100 verses) in BYOD format ships with every
[release](https://github.com/davidgrldo/alkitab-api/releases) — download
`kjv.json`, drop it in a directory, done:

```bash
mkdir -p data && curl -L -o data/kjv.json \
  https://github.com/davidgrldo/alkitab-api/releases/latest/download/kjv.json
ALKITAB_DATA_DIR=./data go run ./cmd/alkitab-api
```

Have another public-domain dump? `cmd/alkitab-convert` turns the common
array-of-books JSON shape (e.g. [thiagobodruk/bible](https://github.com/thiagobodruk/bible))
into BYOD:

```bash
go run ./cmd/alkitab-convert -id kjv -name "King James Version" -lang en en_kjv.json > kjv.json
# USFM, OSIS, or CSV: auto-detected, or -format usfm / osis / csv. Emit CSV: -out csv
# Indonesian book names: -name-locale id. Canon chapter-count check: -validate
# USFM \\f…\\f* and OSIS <note> become verses with type=note

```

Or write the format by hand — one JSON file per translation in
`ALKITAB_DATA_DIR`:

```json
{
  "translation": { "id": "kjv", "name": "King James Version", "language": "en" },
  "books": [
    {
      "id": "3john", "name": "3 John", "abbr": "3John",
      "testament": "NT", "chapters": 1,
      "chapter_data": [
        { "number": 1, "verses": [
          { "verse": 1, "type": "content", "content": "..." }
        ] }
      ]
    }
  ]
}
```

A runtime file with the same `id` overrides the embedded sample. Safe
public-domain candidates: KJV, BBE, and 19th-century Indonesian works such as
Klinkert (1863/1879) and Melayu Baba (1913).

### Indonesian CC0 translation

[Open Word Bible's three Indonesian editions](https://openwordbible.org/id/download/)
are complete 66-book translations dedicated to CC0: Harfiah (`l`), Seimbang
(`b`), and Mudah Dibaca (`r`). Their publisher states that
sentences remain AI-assisted drafts until reviewed. The installer preserves
this review warning and licence in `/v1/translations` metadata. To install the
current export as BYOD data (Python 3 required):

```bash
for edition in l b r; do python3 scripts/install_owb_id.py --edition "$edition"; done
ALKITAB_DATA_DIR=./data go run ./cmd/alkitab-api
curl localhost:3000/v1/owb-id-l/john/3/16
```

The installer checks each upstream export's edition, licence, numbering, and
completeness before writing `data/owb-id-<edition>.json`. Use `--archive path/to/zip`
to convert a previously downloaded export and `--output` to choose a target.
The text is downloaded at installation time; its wording and review state may
change as the upstream project updates its export.
Combined verses remain one textual unit: a verse can expose `to` for a range,
or `holds` for references spanning chapters. A held reference in another
chapter has `alias_of` pointing to its original unit, and is omitted from
search and daily/random sampling to avoid duplicate text hits.

API consumers can use the [OpenAPI 3.1 contract](openapi.yaml) or install the
[TypeScript client](sdk/typescript/README.md) with
`npm install @davidgrldo/alkitab-api`.

The loader validates every file at startup. Each listed book must have every
declared chapter, with unique chapter numbers and unique content verse numbers;
translation metadata, canonical book IDs, verse types, and nonempty verse text
are checked. Invalid files stop startup with a file-specific error.

## Configuration

| Var | Default | Purpose |
|---|---|---|
| `ALKITAB_PORT` | `3000` | Listen port (used when `ALKITAB_LISTEN` is unset) |
| `ALKITAB_LISTEN` | *(none)* | Full listen address, e.g. `127.0.0.1:3000` |
| `ALKITAB_DATA_DIR` | *(none)* | Extra translations directory |
| `ALKITAB_SCRAPE` | `0` | `1` enables the `scrape` adapter |
| `ALKITAB_BASE_URL` | `https://alkitab.mobi` | Scrape base URL |
| `ALKITAB_CORS_ORIGIN` | `*` | Browser origin allowed to read the API; set to one exact origin, or set to an empty string to disable CORS |
| `ALKITAB_RATE_LIMIT_RPS` | `0` | Optional process-wide requests/second limit; burst is twice this value. Health and metrics are exempt. |

## Copyright

This repository distributes **no copyrighted text**. The embedded sample is
public domain (KJV: 3 John, Philemon). Translations like *Terjemahan Baru*
(TB) © LAI 1974 are **not** included; access them at runtime by enabling
`ALKITAB_SCRAPE=1` (a proxy that keeps only an in-memory cache) or by
supplying your own data file, for which you are responsible.

## Microsite

The microsite is live at
**[davidgrldo.github.io/alkitab-api](https://davidgrldo.github.io/alkitab-api/)**.
Its [reader](https://davidgrldo.github.io/alkitab-api/reader.html) runs on
GitHub Pages with all three Open Word Bible Indonesian editions. It supports
search in a Web Worker, side-by-side edition comparison, the same 90/365-day
and New Testament reading plans as the Go API, direct verse links, local
bookmarks with JSON import/export, font sizing, and offline reading after an
edition is opened. A small KJV sample remains the fallback while the full
data is unavailable. Enter the URL of a running API server to use separately
installed translations. GitHub Pages serves static data; it cannot run Go.

The [Pages workflow](.github/workflows/pages.yml) checks OWB exports weekly.
When the data changes, it uploads a candidate artifact and opens a GitHub
issue showing changed verse units, source commits, and review counts. The
published data stays in place until the workflow is run manually with its
`approve_sha` input set to the full candidate catalog hash from the issue.
Approval saves the previous data as an `owb-snapshot-...` release before
deploying. To restore a saved snapshot, run the workflow manually with
`rollback_tag` set to that release tag. The `snapshot_current` input archives
the current data without waiting for a change. A push that changes the site
uses the published data until a new candidate is approved.

For public Go deployments, use `ALKITAB_RATE_LIMIT_RPS`
and monitor `/metrics`; the concurrent request test and `go test ./internal/server -run '^$' -bench BenchmarkSearch -benchmem`
provide a load baseline.
