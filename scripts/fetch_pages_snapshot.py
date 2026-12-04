#!/usr/bin/env python3
"""Download the currently published OWB reader snapshot from GitHub Pages."""

import argparse
import json
import time
import urllib.request
from pathlib import Path

try:
    from scripts.review_owb_update import FILES, snapshot
except ModuleNotFoundError:
    from review_owb_update import FILES, snapshot


def download(url, destination):
    for attempt in range(4):
        try:
            with urllib.request.urlopen(url, timeout=20) as response:
                destination.write_bytes(response.read())
            return
        except Exception:
            if attempt == 3:
                raise
            time.sleep(2 * (attempt + 1))


def fetch(base_url, output):
    output.mkdir(parents=True, exist_ok=True)
    base = base_url.rstrip("/") + "/reader-data/"
    download(base + "catalog.json", output / "catalog.json")
    catalog = json.loads((output / "catalog.json").read_text(encoding="utf-8"))
    files = {item.get("file") for item in catalog.get("translations", [])}
    if files != FILES:
        raise ValueError("published catalog has unexpected files")
    for filename in sorted(files):
        download(base + filename, output / filename)
    snapshot(output)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--base-url", default="https://davidgrldo.github.io/alkitab-api/")
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    fetch(args.base_url, args.output)
    print(f"Downloaded and verified published snapshot in {args.output}")


if __name__ == "__main__":
    main()
