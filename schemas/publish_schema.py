#!/usr/bin/env python3
"""Publish one JSON schema into the tree `schemas/<id>/<version>/<id>.schema.json`.

Run by the release of the package that owns the schema, in a clone of tom_binaries:

    python3 schemas/publish_schema.py --id todo --version 1.0 \
        --source <path to the schema> --binaries <path to the tom_binaries clone> \
        [--owner <package>] [--source-label <where the source lives>] [--no-commit]

What it does, in this order (see schemas/README.md):

1. checks the source: valid JSON, a `$schema` naming a dialect the validator knows, valid in
   that dialect, and a `$id` that equals the raw URL of `<id>/<version>`;
2. copies it into the tree; a published file is never rewritten with different content (the
   run is refused and the difference named), and the same content is a no-op;
3. updates the table of `schemas/README.md` (the row of the id, its published versions);
4. commits only the paths it wrote (`git commit --only`); the push is `tom_push_binaries`'s.

Exit codes: 0 published or already published, 1 refused, 2 usage.
"""
import argparse
import json
import os
import re
import subprocess
import sys

RAW_BASE = 'https://raw.githubusercontent.com/al-the-bear/tom_binaries/main/schemas'
ID_RE = re.compile(r'^[a-z][a-z0-9-]*$')
VERSION_RE = re.compile(r'^(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)$')
TABLE_START = '<!-- schemas-table:start -->'
TABLE_END = '<!-- schemas-table:end -->'
TABLE_HEAD = ['| Id | Owner | Source | Published versions |', '| --- | --- | --- | --- |']
UNPUBLISHED = "published with its owner's release"


class Refused(Exception):
    """The schema cannot be published as asked; the message says why."""


def raw_url(schema_id, version):
    return '%s/%s/%s/%s.schema.json' % (RAW_BASE, schema_id, version, schema_id)


def rel_path(schema_id, version):
    return 'schemas/%s/%s/%s.schema.json' % (schema_id, version, schema_id)


def check_source(text, schema_id, version):
    """Returns the parsed schema, or raises Refused naming what is wrong."""
    try:
        schema = json.loads(text)
    except json.JSONDecodeError as e:
        raise Refused('the source is not valid JSON: %s' % e)
    if not isinstance(schema, dict):
        raise Refused('the source is not a JSON object')
    dialect = schema.get('$schema')
    if not dialect:
        raise Refused('the source declares no $schema, so its dialect is unknown')
    import jsonschema
    from jsonschema import validators
    cls = validators.validator_for(schema, default=None)
    if cls is None:
        raise Refused('the dialect %s is not one the validator knows' % dialect)
    try:
        cls.check_schema(schema)
    except jsonschema.exceptions.SchemaError as e:
        where = '/'.join(str(p) for p in e.absolute_path) or '(root)'
        raise Refused('the source is not a valid %s schema at %s: %s' % (dialect, where, e.message))
    want = raw_url(schema_id, version)
    if schema.get('$id') != want:
        raise Refused('its $id is %r, but must be the raw URL of %s/%s: %s'
                      % (schema.get('$id'), schema_id, version, want))
    return schema


def differences(old, new, path=''):
    """The JSON paths at which two parsed documents differ (at most a few)."""
    if type(old) is not type(new):
        return [path or '(root)']
    if isinstance(old, dict):
        out = []
        for k in sorted(set(old) | set(new)):
            p = '%s/%s' % (path, k)
            if k not in old or k not in new:
                out.append(p)
            else:
                out += differences(old[k], new[k], p)
        return out
    if isinstance(old, list):
        if len(old) != len(new):
            return [path or '(root)']
        out = []
        for i, (a, b) in enumerate(zip(old, new)):
            out += differences(a, b, '%s/%d' % (path, i))
        return out
    return [] if old == new else [path or '(root)']


def place(binaries, schema_id, version, text, schema):
    """Writes the file; returns True when written, False when it was there already."""
    target = os.path.join(binaries, rel_path(schema_id, version))
    if os.path.exists(target):
        with open(target, encoding='utf-8') as f:
            published = json.load(f)
        if published == schema:
            return False
        diff = differences(published, schema)
        raise Refused('%s is published with different content, and a published folder is immutable '
                      '(publish a new version instead); it differs at %s'
                      % (rel_path(schema_id, version), ', '.join(diff[:8]) + (' …' if len(diff) > 8 else '')))
    os.makedirs(os.path.dirname(target), exist_ok=True)
    with open(target, 'w', encoding='utf-8') as f:
        f.write(text if text.endswith('\n') else text + '\n')
    return True


def version_key(v):
    major, minor = v.split('.')
    return int(major), int(minor)


def published_versions(binaries, schema_id):
    folder = os.path.join(binaries, 'schemas', schema_id)
    if not os.path.isdir(folder):
        return []
    found = [v for v in os.listdir(folder)
             if VERSION_RE.match(v) and os.path.isfile(os.path.join(folder, v, schema_id + '.schema.json'))]
    return sorted(found, key=version_key)


def parse_table(lines):
    rows = []
    for ln in lines:
        cells = [c.strip() for c in ln.strip().strip('|').split('|')]
        if len(cells) == 4 and cells[0].startswith('`'):
            rows.append(cells)
    return rows


def read_table(binaries):
    path = os.path.join(binaries, 'schemas', 'README.md')
    with open(path, encoding='utf-8') as f:
        text = f.read()
    if TABLE_START not in text or TABLE_END not in text:
        raise Refused('schemas/README.md has no table markers (%s … %s)' % (TABLE_START, TABLE_END))
    return text


def check_row(binaries, schema_id, owner, source_label):
    """Refuses before anything is written when the table cannot take the id."""
    body = read_table(binaries).split(TABLE_START, 1)[1].split(TABLE_END, 1)[0]
    if any(r[0] == '`%s`' % schema_id for r in parse_table(body.strip().splitlines())):
        return
    if not owner or not source_label:
        raise Refused('schemas/README.md has no row for %r: name its --owner and --source-label' % schema_id)


def update_readme(binaries, schema_id, owner, source_label):
    """Writes the id's row with every version on disk; returns True when the file changed."""
    path = os.path.join(binaries, 'schemas', 'README.md')
    text = read_table(binaries)
    head, rest = text.split(TABLE_START, 1)
    body, tail = rest.split(TABLE_END, 1)
    rows = parse_table(body.strip().splitlines())
    versions = published_versions(binaries, schema_id)
    cell = ', '.join('[%s](%s/%s/%s.schema.json)' % (v, schema_id, v, schema_id) for v in versions) or UNPUBLISHED
    for row in rows:
        if row[0] == '`%s`' % schema_id:
            if owner:
                row[1] = owner
            if source_label:
                row[2] = source_label
            row[3] = cell
            break
    else:
        if not owner or not source_label:
            raise Refused('schemas/README.md has no row for %r: name its --owner and --source-label' % schema_id)
        rows.append(['`%s`' % schema_id, owner, source_label, cell])
    rows.sort(key=lambda r: r[0])
    table = '\n'.join(TABLE_HEAD + ['| %s |' % ' | '.join(r) for r in rows])
    new = '%s%s\n%s\n%s%s' % (head, TABLE_START, table, TABLE_END, tail)
    if new == text:
        return False
    with open(path, 'w', encoding='utf-8') as f:
        f.write(new)
    return True


def commit(binaries, paths, schema_id, version):
    def git(*args):
        return subprocess.run(['git', '-C', binaries] + list(args), check=True,
                              capture_output=True, text=True)
    git('add', '--', *paths)
    git('commit', '--only', '-m', 'schemas: publish %s %s' % (schema_id, version), '--', *paths)


def publish(schema_id, version, source, binaries, owner=None, source_label=None, do_commit=True):
    """Publishes one schema; returns a one-line report. Raises Refused."""
    if not ID_RE.match(schema_id):
        raise Refused('the id %r is not lower case letters, digits and hyphens' % schema_id)
    if not VERSION_RE.match(version):
        raise Refused('the version %r is not <major>.<minor>' % version)
    if not os.path.isdir(os.path.join(binaries, 'schemas')):
        raise Refused('%s holds no schemas/ folder: is it a tom_binaries clone?' % binaries)
    with open(source, encoding='utf-8') as f:
        text = f.read()
    schema = check_source(text, schema_id, version)
    check_row(binaries, schema_id, owner, source_label)
    wrote = []
    if place(binaries, schema_id, version, text, schema):
        wrote.append(rel_path(schema_id, version))
    if update_readme(binaries, schema_id, owner, source_label):
        wrote.append('schemas/README.md')
    if not wrote:
        return '%s %s is published already with this content: nothing to do' % (schema_id, version)
    if do_commit:
        commit(binaries, wrote, schema_id, version)
    return 'published %s %s (%s)%s' % (schema_id, version, ', '.join(wrote),
                                        '; committed, push with tom_push_binaries' if do_commit else '')


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__.split('\n')[0])
    ap.add_argument('--id', required=True, help='the schema id, e.g. todo')
    ap.add_argument('--version', required=True, help='<major>.<minor>, e.g. 1.0')
    ap.add_argument('--source', required=True, help='the schema file to publish')
    ap.add_argument('--binaries', default=os.path.dirname(os.path.dirname(os.path.abspath(__file__))),
                    help='the tom_binaries clone (default: the one holding this script)')
    ap.add_argument('--owner', help='the owning package, for a row the table does not have yet')
    ap.add_argument('--source-label', help='where the source lives, for the table')
    ap.add_argument('--no-commit', action='store_true', help='write the files, commit nothing')
    a = ap.parse_args(argv)
    try:
        print(publish(a.id, a.version, a.source, a.binaries, a.owner, a.source_label, not a.no_commit))
        return 0
    except Refused as e:
        print('refused: %s' % e, file=sys.stderr)
        return 1


if __name__ == '__main__':
    sys.exit(main())
