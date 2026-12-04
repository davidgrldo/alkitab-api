import json
import tempfile
import unittest
import zipfile
from pathlib import Path

from scripts.install_owb_id import BOOK_IDS, convert, load_archive


def sample_export(edition="l"):
    books = []
    for code in BOOK_IDS:
        books.append({"code": code, "name": code, "chapters": [{
            "chapter": 1, "verses": [{"verse": 1, "to": 2, "text": "Contoh ayat."}]
        }]})
    return {"manifest": {"edition": f"owb-id-{edition}", "language": "id", "format": "json",
                         "numbering": "english", "licence": "CC0 1.0 Universal",
                         "missing": {"count": 0}}, "books": books}


class InstallerTests(unittest.TestCase):
    def test_all_indonesian_editions(self):
        for edition, name in (("l", "Harfiah"), ("b", "Seimbang"), ("r", "Mudah Dibaca")):
            with self.subTest(edition=edition):
                result = convert(sample_export(edition), edition)
                self.assertEqual(result["translation"]["id"], f"owb-id-{edition}")
                self.assertIn(name, result["translation"]["name"])
        with self.assertRaises(ValueError):
            convert(sample_export("l"), "b")
    def test_conversion_preserves_rights_and_bridges(self):
        result = convert(sample_export())
        self.assertEqual(result["translation"]["license"], "CC0-1.0")
        self.assertEqual(len(result["books"]), 66)
        verse = result["books"][0]["chapter_data"][0]["verses"][0]
        self.assertEqual((verse["verse"], verse["to"]), (1, 2))
        self.assertEqual(len(result["books"][0]["chapter_data"][0]["verses"]), 1)

    def test_cross_chapter_held_verse_is_an_alias(self):
        data = sample_export()
        isa = next(book for book in data["books"] if book["code"] == "ISA")
        isa["chapters"][0]["verses"] = [{"verse": 1, "text": "A shared sentence.",
                                           "holds": ["ISA.1.1", "ISA.2.1"]}]
        isa["chapters"].append({"chapter": 2, "verses": []})
        result = convert(data)
        book = next(book for book in result["books"] if book["id"] == "isa")
        source = book["chapter_data"][0]["verses"][0]
        alias = book["chapter_data"][1]["verses"][0]
        self.assertEqual(len(source["holds"]), 2)
        self.assertEqual(alias["alias_of"], {"book": "isa", "chapter": 1, "verse": 1})

    def test_archive_and_license_validation(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "export.zip"
            with zipfile.ZipFile(path, "w") as archive:
                archive.writestr("owb-id-l.json", json.dumps(sample_export()))
            self.assertEqual(len(load_archive(path)["books"]), 66)
        bad = sample_export()
        bad["manifest"]["licence"] = "unknown"
        with self.assertRaises(ValueError):
            convert(bad)


if __name__ == "__main__":
    unittest.main()
