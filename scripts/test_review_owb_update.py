import hashlib
import json
import tempfile
import unittest
from pathlib import Path

from scripts.review_owb_update import decide, prepare, review, snapshot


def corpus(directory, label):
    directory.mkdir()
    translations = []
    for edition in 'lbr':
        filename = f'owb-id-{edition}.json'
        text = f'{label} {edition}'
        content = {'translation': {'id': f'owb-id-{edition}'}, 'books': [
            {'id': 'gen', 'chapter_data': [{'number': 1, 'verses': [{'verse': 1, 'type': 'content', 'content': text}]}]}
        ]}
        raw = json.dumps(content).encode()
        (directory / filename).write_bytes(raw)
        translations.append({'id': f'owb-id-{edition}', 'file': filename,
                             'sha256': hashlib.sha256(raw).hexdigest(), 'source_commit': label,
                             'review_counts': {'draft': 1}})
    (directory / 'catalog.json').write_text(json.dumps({'translations': translations}))


class ReviewTests(unittest.TestCase):
    def test_changed_candidate_is_gated_and_snapshot_verified(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            old, new, output = root / 'old', root / 'new', root / 'output'
            corpus(old, 'old')
            corpus(new, 'new')
            report = review(new, old)
            self.assertTrue(report['changed'])
            self.assertIn('Perubahan unit ayat', report['markdown'])
            self.assertEqual(decide('schedule', True, '', report['candidate_sha']), 'none')
            self.assertEqual(decide('push', True, '', report['candidate_sha']), 'previous')
            staged = prepare(new, old, output, 'push')
            self.assertEqual(staged['mode'], 'previous')
            self.assertEqual(snapshot(output)[1], report['previous_sha'])
            approved = prepare(new, old, output, 'workflow_dispatch', report['candidate_sha'])
            self.assertEqual(approved['mode'], 'candidate')
            self.assertTrue(approved['snapshot_previous'])
            self.assertEqual(snapshot(output)[1], report['candidate_sha'])
            with self.assertRaises(ValueError):
                prepare(new, old, output, 'workflow_dispatch', '0' * 64)
            (new / 'owb-id-l.json').write_text('{}')
            with self.assertRaises(ValueError):
                snapshot(new)

    def test_rollback_and_unchanged(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            old, new, rollback, output = (root / name for name in ('old', 'new', 'rollback', 'output'))
            corpus(old, 'same')
            corpus(new, 'same')
            corpus(rollback, 'earlier')
            self.assertFalse(review(new, old)['changed'])
            self.assertEqual(prepare(new, old, output, 'schedule')['mode'], 'none')
            result = prepare(new, old, output, 'workflow_dispatch', rollback_dir=rollback)
            self.assertEqual(result['mode'], 'rollback')
            self.assertTrue(result['snapshot_previous'])
            self.assertEqual(snapshot(output)[1], snapshot(rollback)[1])


if __name__ == '__main__':
    unittest.main()
