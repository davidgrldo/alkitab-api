#!/usr/bin/env python3
"""Validate OWB editions and prepare static GitHub Pages reader data."""

import argparse
import hashlib
import json
from pathlib import Path

try:
    from scripts.install_owb_id import EDITION_NAMES
except ModuleNotFoundError:
    from install_owb_id import EDITION_NAMES


def build(input_dir: Path, output_dir: Path, previous=None):
    output_dir.mkdir(parents=True, exist_ok=True)
    translations = []
    report = ["# Open Word Bible data refresh", "", "| Edition | Source commit | Review status | Addressable verses | Change |", "|---|---|---|---:|---|"]
    old = {item["id"]: item for item in (previous or {}).get("translations", [])}
    counts = set()
    for edition in EDITION_NAMES:
        version = f"owb-id-{edition}"
        source = input_dir / f"{version}.json"
        data = json.loads(source.read_text(encoding="utf-8"))
        metadata = data["translation"]
        books = data["books"]
        if metadata["id"] != version or metadata["license"] != "CC0-1.0" or len(books) != 66:
            raise ValueError(f"invalid metadata or books: {version}")
        chapters = [ch for book in books for ch in book["chapter_data"]]
        count = sum((verse.get("to", verse["verse"]) - verse["verse"] + 1)
                    for ch in chapters for verse in ch["verses"] if verse["type"] == "content")
        if len(chapters) != 1189 or count < 30000:
            raise ValueError(f"incomplete corpus: {version}: {len(chapters)} chapters, {count} verses")
        counts.add(count)
        checksum = hashlib.sha256(source.read_bytes()).hexdigest()
        item = {**metadata, "books": 66, "chapters": len(chapters), "verses": count, "sha256": checksum,
                "file": f"{version}.json"}
        translations.append(item)
        (output_dir / source.name).write_bytes(source.read_bytes())
        before = old.get(version)
        change = "new" if not before else ("unchanged" if before["sha256"] == checksum else "updated")
        report.append(f'| {version} | {metadata.get("source_commit", "unknown")} | {json.dumps(metadata.get("review_counts", {}), ensure_ascii=False)} | {count} | {change} |')
    if len(counts) != 1:
        raise ValueError(f"edition address counts disagree: {sorted(counts)}")
    catalog = {"translations": translations}
    (output_dir / "catalog.json").write_text(json.dumps(catalog, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
    return "\n".join(report) + "\n"


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--input", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--previous", type=Path)
    args = parser.parse_args()
    previous = json.loads(args.previous.read_text()) if args.previous and args.previous.exists() else None
    print(build(args.input, args.output, previous))


if __name__ == "__main__":
    main()
