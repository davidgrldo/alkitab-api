#!/usr/bin/env python3
"""Review a Pages OWB candidate, gate publication, and preserve rollback inputs."""

import argparse
import hashlib
import json
import re
import shutil
from pathlib import Path

FILES = {f"owb-id-{edition}.json" for edition in "lbr"}


def snapshot(directory):
    catalog_path = directory / "catalog.json"
    catalog = json.loads(catalog_path.read_text(encoding="utf-8"))
    translations = catalog.get("translations", [])
    if {item.get("file") for item in translations} != FILES:
        raise ValueError(f"snapshot does not contain exactly three OWB editions: {directory}")
    for item in translations:
        path = directory / item["file"]
        digest = hashlib.sha256(path.read_bytes()).hexdigest()
        if digest != item.get("sha256"):
            raise ValueError(f"snapshot checksum mismatch: {path}")
    digest = hashlib.sha256(catalog_path.read_bytes()).hexdigest()
    return catalog, digest


def verse_map(path):
    data = json.loads(path.read_text(encoding="utf-8"))
    return {(book["id"], chapter["number"], verse["verse"], verse["type"], verse.get("order", 0)):
            json.dumps(verse, ensure_ascii=False, sort_keys=True)
            for book in data["books"] for chapter in book["chapter_data"]
            for verse in chapter["verses"]}


def review(candidate_dir, previous_dir):
    current, candidate_sha = snapshot(candidate_dir)
    previous, previous_sha = snapshot(previous_dir)
    old = {item["id"]: item for item in previous["translations"]}
    lines = ["# Kandidat pembaruan Open Word Bible", "",
             f"Hash katalog kandidat: `{candidate_sha}`", f"Hash katalog tayang: `{previous_sha}`", "",
             "| Edisi | Commit lama | Commit baru | Perubahan unit ayat | Status tinjauan lama → baru |",
             "|---|---|---|---:|---|"]
    examples = []
    for item in current["translations"]:
        prior = old[item["id"]]
        old_verses = verse_map(previous_dir / prior["file"])
        new_verses = verse_map(candidate_dir / item["file"])
        keys = sorted(set(old_verses) | set(new_verses))
        changed = [key for key in keys if old_verses.get(key) != new_verses.get(key)]
        old_status = json.dumps(prior.get("review_counts", {}), ensure_ascii=False)
        new_status = json.dumps(item.get("review_counts", {}), ensure_ascii=False)
        lines.append(f'| {item["id"]} | `{prior.get("source_commit", "")[:12]}` | `{item.get("source_commit", "")[:12]}` | {len(changed)} | `{old_status}` → `{new_status}` |')
        for book, chapter, verse, kind, order in changed[:3]:
            key = (book, chapter, verse, kind, order)
            before = (old_verses.get(key) or "[baru]").replace("\n", " ")[:120]
            after = (new_verses.get(key) or "[dihapus]").replace("\n", " ")[:120]
            examples.append(f'- **{item["id"]} {book} {chapter}:{verse} ({kind})**: `{before}` → `{after}`')
    if examples:
        lines += ["", "Contoh perubahan:", "", *examples]
    lines += ["", "Untuk menyetujui kandidat, jalankan workflow `pages` secara manual dengan input `approve_sha` sesuai hash katalog kandidat di atas."]
    return {"candidate_sha": candidate_sha, "previous_sha": previous_sha,
            "changed": candidate_sha != previous_sha, "markdown": "\n".join(lines) + "\n"}


def decide(event, changed, approved_sha, candidate_sha, rollback=False):
    if rollback:
        if approved_sha:
            raise ValueError("approve_sha and rollback_tag cannot be combined")
        return "rollback"
    if approved_sha:
        if not re.fullmatch(r"[a-f0-9]{64}", approved_sha) or approved_sha != candidate_sha:
            raise ValueError("approve_sha does not match the current candidate")
        return "candidate"
    if changed:
        return "previous" if event == "push" else "none"
    return "candidate" if event != "schedule" else "none"


def prepare(candidate_dir, previous_dir, output_dir, event, approved_sha="", rollback_dir=None):
    result = review(candidate_dir, previous_dir)
    mode = decide(event, result["changed"], approved_sha, result["candidate_sha"], rollback_dir is not None)
    if mode != "none":
        source = {"candidate": candidate_dir, "previous": previous_dir, "rollback": rollback_dir}[mode]
        snapshot(source)
        output_dir.mkdir(parents=True, exist_ok=True)
        for name in ["catalog.json", *sorted(FILES)]:
            shutil.copyfile(source / name, output_dir / name)
    result.update({"mode": mode, "deploy": mode != "none",
                   "snapshot_previous": mode == "rollback" or (mode == "candidate" and result["changed"]),
                   "previous_tag": f'owb-snapshot-{result["previous_sha"][:12]}'})
    return result


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--candidate", type=Path, required=True)
    parser.add_argument("--previous", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--event", choices=["push", "schedule", "workflow_dispatch"], required=True)
    parser.add_argument("--approve-sha", default="")
    parser.add_argument("--rollback", type=Path)
    parser.add_argument("--report", type=Path, required=True)
    parser.add_argument("--result", type=Path, required=True)
    args = parser.parse_args()
    result = prepare(args.candidate, args.previous, args.output, args.event, args.approve_sha, args.rollback)
    args.report.write_text(result.pop("markdown"), encoding="utf-8")
    args.result.write_text(json.dumps(result, indent=2) + "\n", encoding="utf-8")
    print(json.dumps(result))


if __name__ == "__main__":
    main()
