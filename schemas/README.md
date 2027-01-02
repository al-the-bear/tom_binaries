# Schemas

The JSON schemas the Tom tools check documents against, published here so that
every schema has a URL reachable from anywhere. A tool that knows a schema keeps
a bundled copy of it, for offline use and speed; this tree is the published
record those copies come from.

## Layout

```text
schemas/
  <id>/<version>/<id>.schema.json   one published schema
  README.md                         this file: the rules and the table of schemas
  publish_schema.py                 the publish step
  test_publish_schema.py            its tests
```

- **`<id>`** names the schema: lower case letters, digits and hyphens
  (`todo`, `dependency-change`).
- **`<version>`** is the schema's own `<major>.<minor>`, counted per schema and
  independent of the version of the package that owns it.

## The `$id` rule

Every published schema's `$id` is the raw GitHub URL of its own file:

```text
https://raw.githubusercontent.com/al-the-bear/tom_binaries/main/schemas/<id>/<version>/<id>.schema.json
```

A document or a schema that refers to it uses that URL, and a tool resolves it
to its bundled copy first.

## The version rule

A published folder is **immutable**: its file is never rewritten. A change of a
schema is published as a new folder:

- an **additive** change (a new optional property, a widened enum) publishes a
  new minor, `1.0` → `1.1`;
- a **breaking** change (a property removed or renamed, a type narrowed, a new
  required property) publishes a new major, `1.1` → `2.0`.

The source's `$id` names the version it is published as, so the source is
changed to the new `$id` together with the change itself.

## Publishing

Publishing a schema is a step of the release of the package that owns it. In a
clone of this repository:

```text
python3 schemas/publish_schema.py --id <id> --version <major>.<minor> \
    --source <the schema file> [--binaries <this clone>] \
    [--owner <package> --source-label <where its source lives>]
```

The script

1. checks that the source is valid JSON, declares a dialect in `$schema` and is
   valid in it, and that its `$id` is the raw URL of `<id>/<version>`;
2. copies it into the tree. A file already published with the same content is
   left alone; with different content the run is refused, naming the JSON paths
   that differ;
3. updates the table below (`--owner` and `--source-label` are needed only for
   an id the table does not have yet);
4. commits only the paths it wrote (`git commit --only`). The push is
   `tom_push_binaries`'s.

It exits 0 when the schema is published or was already, 1 when it refuses.
Its tests run with `python3 schemas/test_publish_schema.py`; they need
`jsonschema` and `git`.

## The schemas

<!-- schemas-table:start -->
| Id | Owner | Source | Published versions |
| --- | --- | --- | --- |
| `candidates-sync-plan` | tom_specs_clitool | tom_ai/ai_build/tom_specs_clitool/schemas/candidates-sync-plan/1.0 | [1.0](candidates-sync-plan/1.0/candidates-sync-plan.schema.json) |
| `change-report` | tom_specs_clitool | tom_ai/ai_build/tom_specs_clitool/schemas/change-report/1.1 | [1.0](change-report/1.0/change-report.schema.json), [1.1](change-report/1.1/change-report.schema.json) |
| `clarification-worklist` | `tom_specs_clitool` | `tom_ai_build/tom_specs_clitool/schemas/clarification-worklist` | [1.0](clarification-worklist/1.0/clarification-worklist.schema.json) |
| `consolidation` | tom_specs_clitool | tom_specs_clitool/schemas/consolidation/1.0 | [1.0](consolidation/1.0/consolidation.schema.json) |
| `dependency-change` | tom_specs_model | tom_ai_build/tom_specs_model/schemas/dependency-change | [1.0](dependency-change/1.0/dependency-change.schema.json), [1.1](dependency-change/1.1/dependency-change.schema.json), [1.2](dependency-change/1.2/dependency-change.schema.json), [1.3](dependency-change/1.3/dependency-change.schema.json), [1.4](dependency-change/1.4/dependency-change.schema.json), [1.5](dependency-change/1.5/dependency-change.schema.json) |
| `dependency-update-plan` | tom_specs_clitool | tom_ai/ai_build/tom_specs_clitool/schemas/dependency-update-plan/1.0 | [1.0](dependency-update-plan/1.0/dependency-update-plan.schema.json) |
| `process-flow` | `tom_vscode_extension` | brought by its owner's release | published with its owner's release |
| `todo` | tom_todo_model | _ai/schemas/yaml/todo.schema.json | [1.0](todo/1.0/todo.schema.json), [1.1](todo/1.1/todo.schema.json), [1.2](todo/1.2/todo.schema.json), [1.3](todo/1.3/todo.schema.json), [1.4](todo/1.4/todo.schema.json), [1.5](todo/1.5/todo.schema.json) |
<!-- schemas-table:end -->

- **`change-report`**: a review round's change report and a release's change
  report (DocSpecs `change-report`).
- **`dependency-change`**: an entry of a release document's dependency changes,
  a todo with the specification's fields beside it.
- **`process-flow`**: the flow facet of a process definition, its states,
  transitions and end mapping.
- **`todo`**: the workspace's todo files (`*.todo.yaml`); it changes with the
  releases of `tom_todo_model`.
