import json
import tempfile
import unittest
from pathlib import Path

from scripts.build_pages_data import build


class PagesDataTests(unittest.TestCase):
    def test_builds_catalog_and_detects_change(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            source, output = root / 'source', root / 'output'
            source.mkdir()
            books = [{'id': f'book-{i}', 'chapter_data': [
                {'number': n, 'verses': [{'verse': 1, 'to': 27, 'type': 'content', 'content': 'sample'}]}
                for n in range(1, (1189 // 66) + (i < (1189 % 66)) + 1)]}
                for i in range(66)]
            for edition in 'lbr':
                version = f'owb-id-{edition}'
                (source / f'{version}.json').write_text(json.dumps({
                    'translation': {'id': version, 'license': 'CC0-1.0', 'review_counts': {'draft': 30000}},
                    'books': books,
                }))
            report = build(source, output)
            catalog = json.loads((output / 'catalog.json').read_text())
            self.assertEqual(len(catalog['translations']), 3)
            self.assertEqual({item['chapters'] for item in catalog['translations']}, {1189})
            self.assertIn('new', report)
            self.assertIn('unchanged', build(source, output, catalog))
            (source / 'owb-id-b.json').write_text('{}')
            with self.assertRaises((KeyError, ValueError)):
                build(source, output, catalog)


if __name__ == '__main__':
    unittest.main()
