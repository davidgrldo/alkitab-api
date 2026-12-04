#!/usr/bin/env python3
"""Install one CC0 Open Word Bible Indonesian edition as BYOD JSON."""

import argparse
import json
import urllib.request
import zipfile
from pathlib import Path

ARCHIVE_URL = "https://github.com/jdegreef/open-word-bible/releases/download/downloads/owb-id-{edition}-json.zip"
EDITION_NAMES = {"l": "Harfiah", "b": "Seimbang", "r": "Mudah Dibaca"}
BOOK_IDS = dict(zip(
    "GEN EXO LEV NUM DEU JOS JDG RUT 1SA 2SA 1KI 2KI 1CH 2CH EZR NEH EST JOB PSA PRO ECC SNG ISA JER LAM EZK DAN HOS JOL AMO OBA JON MIC NAM HAB ZEP HAG ZEC MAL MAT MRK LUK JHN ACT ROM 1CO 2CO GAL EPH PHP COL 1TH 2TH 1TI 2TI TIT PHM HEB JAS 1PE 2PE 1JN 2JN 3JN JUD REV".split(),
    "gen exod lev num deut josh judg ruth 1sam 2sam 1kgs 2kgs 1chr 2chr ezra neh esth job ps prov eccl song isa jer lam ezek dan hos joel amos obad jonah mic nah hab zeph hag zech mal matt mark luke john acts rom 1cor 2cor gal eph phil col 1thess 2thess 1tim 2tim titus phlm heb jas 1pet 2pet 1john 2john 3john jude rev".split(),
))


def load_archive(path):
    with zipfile.ZipFile(path) as archive:
        for info in archive.infolist():
            if info.filename.endswith(".json") and info.file_size <= 20_000_000:
                data = json.loads(archive.read(info))
                if isinstance(data, dict) and "manifest" in data and "books" in data:
                    return data
    raise ValueError("archive has no Open Word Bible JSON export")


def convert(data, edition="l"):
    if edition not in EDITION_NAMES:
        raise ValueError(f"unknown edition {edition}")
    manifest = data["manifest"]
    if (manifest.get("edition") != f"owb-id-{edition}" or manifest.get("language") != "id"
            or manifest.get("format") != "json" or manifest.get("numbering") != "english"
            or not manifest.get("licence", "").startswith("CC0")):
        raise ValueError("unexpected edition, numbering, format, or licence")
    if manifest.get("missing", {}).get("count", 0) != 0:
        raise ValueError("upstream export contains untranslated verses")
    if len(data["books"]) != 66:
        raise ValueError("expected 66 books in the Indonesian export")
    books = []
    chapter_by_key = {}
    seen_by_key = {}
    aliases = []
    for book in data["books"]:
        code = book["code"]
        if code not in BOOK_IDS:
            raise ValueError(f"unknown book code {code}")
        book_id = BOOK_IDS[code]
        chapters = []
        for chapter in book["chapters"]:
            number = chapter["chapter"]
            verses = []
            if chapter.get("title"):
                verses.append({"verse": 1, "type": "title", "content": chapter["title"]})
            seen = set()
            for entry in chapter["verses"]:
                first = entry["verse"]
                last = entry.get("to", first)
                if last < first or last - first > 20:
                    raise ValueError(f"invalid bridge at {code} {number}:{first}")
                held = entry.get("holds", [])
                if held and last != first:
                    raise ValueError(f"mixed bridge forms at {code} {number}:{first}")
                for verse in range(first, last + 1):
                    if verse in seen:
                        raise ValueError(f"duplicate verse at {code} {number}:{verse}")
                    seen.add(verse)
                item = {"verse": first, "type": "content", "content": entry["text"]}
                if last > first:
                    item["to"] = last
                if held:
                    refs = []
                    for value in held:
                        ref_code, ref_chapter, ref_verse = value.split(".")
                        if ref_code not in BOOK_IDS:
                            raise ValueError(f"unknown held book {ref_code}")
                        refs.append({"book": BOOK_IDS[ref_code], "chapter": int(ref_chapter), "verse": int(ref_verse)})
                    anchor = {"book": book_id, "chapter": number, "verse": first}
                    if refs[0] != anchor:
                        raise ValueError(f"held references do not start at {code} {number}:{first}")
                    item["holds"] = refs
                    for ref in refs[1:]:
                        aliases.append((ref, anchor, entry["text"]))
                verses.append(item)
            chapter_out = {"number": number, "verses": verses}
            chapters.append(chapter_out)
            chapter_by_key[(book_id, number)] = chapter_out
            seen_by_key[(book_id, number)] = seen
        books.append({"id": book_id, "name": book["name"], "abbr": code,
                      "testament": "OT" if len(books) < 39 else "NT",
                      "chapters": len(chapters), "chapter_data": chapters})
    for ref, anchor, text in aliases:
        key = (ref["book"], ref["chapter"])
        if key not in chapter_by_key or ref["verse"] in seen_by_key[key]:
            raise ValueError(f"held reference overlaps another verse: {ref}")
        seen_by_key[key].add(ref["verse"])
        chapter_by_key[key]["verses"].append({"verse": ref["verse"], "type": "content",
                                              "content": text, "alias_of": anchor})
    for chapter in chapter_by_key.values():
        chapter["verses"].sort(key=lambda v: (v["verse"], 0 if v["type"] == "title" else 1))
    return {"translation": {
        "id": f"owb-id-{edition}", "name": f"Open Word Bible — Bahasa Indonesia {EDITION_NAMES[edition]}",
        "language": "id", "edition": manifest["edition"],
        "source_url": "https://openwordbible.org/id/download/",
        "license": "CC0-1.0", "review_status": "AI-assisted draft until reviewed",
        "review_counts": manifest.get("status", {}),
        "generated_at": manifest.get("generated_at", ""),
        "source_commit": manifest.get("commit", ""),
    }, "books": books}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--edition", choices=EDITION_NAMES, default="l", help="l=Harfiah, b=Seimbang, r=Mudah Dibaca")
    parser.add_argument("--archive", type=Path, help="use a previously downloaded upstream ZIP")
    parser.add_argument("--output", type=Path, help="output path (default: data/owb-id-<edition>.json)")
    args = parser.parse_args()
    output = args.output or Path(f"data/owb-id-{args.edition}.json")
    archive = args.archive
    if archive is None:
        archive = output.with_suffix(".zip")
        archive.parent.mkdir(parents=True, exist_ok=True)
        urllib.request.urlretrieve(ARCHIVE_URL.format(edition=args.edition), archive)
    result = convert(load_archive(archive), args.edition)
    output.parent.mkdir(parents=True, exist_ok=True)
    temp = output.with_suffix(".json.tmp")
    temp.write_text(json.dumps(result, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
    temp.replace(output)
    print(f"Installed {len(result['books'])} books to {output}")


if __name__ == "__main__":
    main()
