import json
import tempfile
import unittest
import zipfile
from pathlib import Path

from scripts.install_owb_id import BOOK_IDS, convert, load_archive


def sample_export():
    books = []
    for code in BOOK_IDS:
        books.append({"code": code, "name": code, "chapters": [{
            "chapter": 1, "verses": [{"verse": 1, "to": 2, "text": "Contoh ayat."}]
        }]})
    return {"manifest": {"edition": "owb-id-l", "language": "id", "format": "json",
                         "numbering": "english", "licence": "CC0 1.0 Universal",
                         "missing": {"count": 0}}, "books": books}


class InstallerTests(unittest.TestCase):
    def test_conversion_preserves_rights_and_bridges(self):
        result = convert(sample_export())
        self.assertEqual(result["translation"]["license"], "CC0-1.0")
        self.assertEqual(len(result["books"]), 66)
        self.assertEqual([v["verse"] for v in result["books"][0]["chapter_data"][0]["verses"]], [1, 2])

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
