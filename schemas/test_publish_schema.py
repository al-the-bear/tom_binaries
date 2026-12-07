#!/usr/bin/env python3
"""Tests of publish_schema.py, each in a temporary tom_binaries tree with its own git repository.

    python3 schemas/test_publish_schema.py
"""
import json
import os
import shutil
import subprocess
import sys
import tempfile
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import publish_schema as ps  # noqa: E402

README = """# Schemas

<!-- schemas-table:start -->
| Id | Owner | Source | Published versions |
| --- | --- | --- | --- |
| `todo` | `tom_todo_model` | `_ai/schemas/yaml/todo.schema.json` | published with its owner's release |
<!-- schemas-table:end -->

Tail text stays.
"""


def schema(schema_id='todo', version='1.0', **extra):
    s = {'$schema': 'http://json-schema.org/draft-07/schema#', '$id': ps.raw_url(schema_id, version),
         'type': 'object', 'properties': {'id': {'type': 'string'}}}
    s.update(extra)
    return s


class PublishTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.mkdtemp(prefix='publish_schema_test_')
        self.bin = os.path.join(self.tmp, 'tom_binaries')
        os.makedirs(os.path.join(self.bin, 'schemas'))
        with open(os.path.join(self.bin, 'schemas', 'README.md'), 'w') as f:
            f.write(README)
        self.git('init', '-q')
        self.git('config', 'user.email', 'test@example.invalid')
        self.git('config', 'user.name', 'test')
        self.git('add', '.')
        self.git('commit', '-q', '-m', 'init')

    def tearDown(self):
        shutil.rmtree(self.tmp)

    def git(self, *args):
        return subprocess.run(['git', '-C', self.bin] + list(args), check=True,
                              capture_output=True, text=True).stdout

    def source(self, content, name='src.schema.json'):
        p = os.path.join(self.tmp, name)
        with open(p, 'w') as f:
            f.write(content if isinstance(content, str) else json.dumps(content, indent=2))
        return p

    def readme(self):
        with open(os.path.join(self.bin, 'schemas', 'README.md')) as f:
            return f.read()

    def test_first_publish(self):
        out = ps.publish('todo', '1.0', self.source(schema()), self.bin)
        self.assertIn('published todo 1.0', out)
        target = os.path.join(self.bin, 'schemas', 'todo', '1.0', 'todo.schema.json')
        with open(target) as f:
            self.assertEqual(json.load(f), schema())
        self.assertIn('[1.0](todo/1.0/todo.schema.json)', self.readme())
        self.assertIn('Tail text stays.', self.readme())
        # committed, exactly the two paths it wrote, nothing left staged
        self.assertEqual(self.git('show', '--name-only', '--format=', 'HEAD').split(),
                         ['schemas/README.md', 'schemas/todo/1.0/todo.schema.json'])
        self.assertEqual(self.git('status', '--porcelain'), '')

    def test_only_its_own_paths_are_committed(self):
        with open(os.path.join(self.bin, 'other.txt'), 'w') as f:
            f.write('another session\'s work')
        self.git('add', 'other.txt')
        ps.publish('todo', '1.0', self.source(schema()), self.bin)
        self.assertNotIn('other.txt', self.git('show', '--name-only', '--format=', 'HEAD'))
        self.assertIn('A  other.txt', self.git('status', '--porcelain'))

    def test_identical_republish_is_a_no_op(self):
        src = self.source(schema())
        ps.publish('todo', '1.0', src, self.bin)
        head = self.git('rev-parse', 'HEAD')
        out = ps.publish('todo', '1.0', self.source(json.dumps(schema()), 'reformatted.json'), self.bin)
        self.assertIn('nothing to do', out)
        self.assertEqual(self.git('rev-parse', 'HEAD'), head)

    def test_rewrite_is_refused_with_the_difference(self):
        ps.publish('todo', '1.0', self.source(schema()), self.bin)
        changed = schema(properties={'id': {'type': 'integer'}})
        with self.assertRaises(ps.Refused) as ctx:
            ps.publish('todo', '1.0', self.source(changed, 'changed.json'), self.bin)
        self.assertIn('immutable', str(ctx.exception))
        self.assertIn('/properties/id/type', str(ctx.exception))
        with open(os.path.join(self.bin, 'schemas', 'todo', '1.0', 'todo.schema.json')) as f:
            self.assertEqual(json.load(f), schema())

    def test_new_minor_publishes_beside(self):
        ps.publish('todo', '1.0', self.source(schema()), self.bin)
        ps.publish('todo', '1.1', self.source(schema(version='1.1'), 'v11.json'), self.bin)
        self.assertIn('[1.0](todo/1.0/todo.schema.json), [1.1](todo/1.1/todo.schema.json)', self.readme())

    def test_wrong_id_is_refused(self):
        bad = schema()
        bad['$id'] = 'https://tom.ai/schemas/yaml/todo.schema.json'
        with self.assertRaises(ps.Refused) as ctx:
            ps.publish('todo', '1.0', self.source(bad), self.bin)
        self.assertIn(ps.raw_url('todo', '1.0'), str(ctx.exception))
        self.assertFalse(os.path.exists(os.path.join(self.bin, 'schemas', 'todo')))

    def test_id_of_another_version_is_refused(self):
        with self.assertRaises(ps.Refused):
            ps.publish('todo', '1.1', self.source(schema(version='1.0')), self.bin)

    def test_invalid_schema_is_refused(self):
        bad = schema(type='objekt')
        with self.assertRaises(ps.Refused) as ctx:
            ps.publish('todo', '1.0', self.source(bad), self.bin)
        self.assertIn('not a valid', str(ctx.exception))

    def test_invalid_json_is_refused(self):
        with self.assertRaises(ps.Refused) as ctx:
            ps.publish('todo', '1.0', self.source('{"$schema": '), self.bin)
        self.assertIn('not valid JSON', str(ctx.exception))

    def test_unknown_dialect_is_refused(self):
        bad = schema()
        bad['$schema'] = 'https://example.invalid/no-such-dialect'
        with self.assertRaises(ps.Refused) as ctx:
            ps.publish('todo', '1.0', self.source(bad), self.bin)
        self.assertIn('dialect', str(ctx.exception))

    def test_a_new_id_needs_owner_and_source_label(self):
        with self.assertRaises(ps.Refused):
            ps.publish('change-report', '1.0', self.source(schema('change-report')), self.bin)
        self.assertEqual(self.git('status', '--porcelain'), '')  # refused before anything was written
        ps.publish('change-report', '1.0', self.source(schema('change-report'), 'cr.json'), self.bin,
                   owner='`tom_specs_clitool`', source_label='`tom_specs_clitool/schemas/change-report.schema.json`')
        self.assertIn('| `change-report` | `tom_specs_clitool` |', self.readme())

    def test_bad_version_and_id_are_refused(self):
        for sid, ver in (('todo', '1'), ('todo', '1.0.0'), ('Todo', '1.0'), ('todo', '01.0')):
            with self.assertRaises(ps.Refused):
                ps.publish(sid, ver, self.source(schema()), self.bin)

    def test_command_line_exit_codes(self):
        self.assertEqual(ps.main(['--id', 'todo', '--version', '1.0', '--source', self.source(schema()),
                                  '--binaries', self.bin]), 0)
        bad = schema()
        bad['$id'] = 'x'
        self.assertEqual(ps.main(['--id', 'todo', '--version', '1.1', '--source', self.source(bad, 'b.json'),
                                  '--binaries', self.bin]), 1)


if __name__ == '__main__':
    unittest.main()
