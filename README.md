# Tom Binaries

Latest version: `dev`

## Setting up a new host

Two steps typed by hand, nothing before them needs a script, Python or Dart:

1. Clone this repository (a shallow clone is enough to run the tools):

   ```sh
   git clone --depth 1 https://github.com/al-the-bear/tom_binaries.git
   ```

2. Run its platform folder's buildkit with the root's (or a workspace's)
   repository and the folder the tree goes into:

   ```sh
   tom_binaries/tom/<platform>/buildkit :ws-install <url> <target>
   ```

   On Windows: `tom_binaries\tom\win32-x64\buildkit.exe :ws-install <url> <target>`.

`:ws-install` checks its prerequisites first (git with a user name and e-mail,
the URL readable with your key or token, the target empty or absent, the
platform folder, disk space, on Windows the right to create symbolic links),
then clones the root, the workspaces and every entry of `repos.yaml`, links
this clone into the tree where its `repos.yaml` has a `tom_binaries` entry,
sets up the `_ai` state, hooks, merge drivers and the skills' entry points, and
writes `TOM_BINARY_PATH` and the platform folder on `PATH` (the top of
`~/.zshenv` and `~/.bashrc`; on Windows the user environment). Run it again on
the same tree to repair it: it never pulls. `buildkit help ws-install` has
the options.

## Structure

The fleet's three platforms, each built on its own host:

```text
tom/
├── darwin-arm64/    # macOS Apple Silicon
├── linux-x64/
└── win32-x64/       # Windows (.exe)
```

A platform folder is named `<os>-<arch>` with the os `darwin`, `linux` or
`win32`: the Windows folder is `win32-x64`. The older `*_pull_executables`
scripts at the top level (among them `windows-x64_*.ps1`, named before the
folders were) are replaced by `buildkit :skill-pull-binaries` and
`:ws-install`.

Each platform folder holds the workspace's CLI binaries (dcli, buildkit, …)
and the two binaries the VS Code extension carries:

| File | What |
| --- | --- |
| `tom_bs[.exe]` | the DartScript bridge (`tom_ai/vscode/tom_vscode_bridge`) |
| `tom_bs.build.json` | its build stamp: the versioner stamp it prints on start (version, build, commit), build time, platform, hash of the bridge sources it was built from (no host: the repository is public) |
| `validate_codespecs[.exe]` | CodeSpecs validation (`tom_ai/ai_build/tom_specs_clitool`) |
| `validate_codespecs.build.json` | its build stamp: the hash of the source it was built from, clitool commit, build time |
| `spec_checks[.exe]` | the TomSpecs process checks (`tom_ai/ai_build/tom_specs_clitool`) |
| `spec_checks.build.json` | its build stamp, as for `validate_codespecs` |

Those six are written by the extension's from-source builds
(`compile_and_install.sh` / `.ps1`, `create_vsix*`, and
`compile_and_install --binaries-only`): each build puts its host's platform
folder's files here, commits exactly those files and pushes, so the folder
holds the latest build of that platform's host. The multi-platform VSIX
scripts take them from here: `create_currentbinaries_vsix` (this host's built
now, the others as they are) and `create_fleetcompiled_vsix` (every fleet
platform built now on its own host), and `create_layerbinaries_vsix`, which
builds the VSIX from the extension's source with every platform's binaries
from here and needs no Dart SDK (without a checkout of this repository it
clones it). `npm run binaries:report` in the extension says, per platform,
which binaries are older than the sources. See
`tom_ai/vscode/tom_vscode_extension/README.md` § Private distribution.

The Tom Secrets Manager (from `app_secrets_manager/tom_secrets_build`'s
`:release` on the platform's host; darwin-arm64, linux-x64 and win32-x64):

| Path | What |
| --- | --- |
| `tom_secrets_manager/` | the tools for a server: `bin/tsm`, `bin/tom_secrets_service`, `bin/tsm-browser-host`, on Windows `bin/tom-secrets-service-host.exe` (the system install's service host), `lib/` (tom_pqc's native library, which the service loads), `LICENSE`, `THIRD_PARTY.md`, `licenses/` |
| `tsm` | darwin-arm64, linux-x64: a link to `tom_secrets_manager/bin/tsm`, so `tsm` is on the PATH and still finds the service beside its real path |
| `tsm.cmd`, `tsm` | win32-x64: `tsm.cmd` (cmd, PowerShell) and `tsm` (Git Bash) start `tom_secrets_manager\bin\tsm.exe` by its path, so it finds the service beside it |
| `Tom Secrets Manager.app` | darwin-arm64: the desktop app, signed with the team's Developer ID and notarised, with the AutoFill provider and the Safari extension; `tsm` and the service inside it (`Contents/Resources/tsm`) |
| `tom_secrets_app/` | linux-x64: the desktop app's bundle (`tom_secrets_app`), `tsm` and the service in its `tsm/` folder |
| `Tom Secrets Manager/` | win32-x64: the desktop app's folder (`tom_secrets_app.exe`), `tsm`, the service and the passkey plugin in its `tsm\` folder; the Windows package (MSIX) and the Store's are released separately |

The office editors' LibreOfficeKit helper (from
`tom_ai/modules/tom_office_host`'s `buildkit :compiler`; darwin-arm64):

| Path | What |
| --- | --- |
| `tom_office_host` | the helper the office editor starts, one per document (protocol 1 on stdin and stdout); ad-hoc signed |
| `libtom_office_host_lok.dylib` | its C trampoline, loaded from beside the executable; ad-hoc signed |

## Schemas

`schemas/` holds the JSON schemas the Tom tools check documents against, each
at a URL reachable from anywhere: `schemas/<id>/<version>/<id>.schema.json`,
whose `$id` is its own raw GitHub URL. A published version is never rewritten;
the release of the package that owns a schema publishes it with
`schemas/publish_schema.py`. The layout, the `$id` and version rules and the
table of every schema are in [`schemas/README.md`](schemas/README.md).

## The VS Code extension as a download

The latest VSIX of the extension is not committed here (GitHub refuses files
over 100 MiB, and every version would stay in the history): it is the asset
`tom-ai-extension.vsix` of the release `vscode-extension-latest`,
<https://github.com/al-the-bear/tom_binaries/releases/download/vscode-extension-latest/tom-ai-extension.vsix>.
Every `create_*_vsix` script of the extension replaces it, and writes
[`vscode_extension/vsix/README.md`](vscode_extension/vsix/README.md): the
commit it was built from, size, script, and the platforms whose Dart binaries
it carries. Install it with `code --install-extension tom-ai-extension.vsix`.

## The MD Browser page bundle

[`md_browser/`](md_browser/) holds the MD Browser page of the VS Code extension
as a platform-independent bundle for hosts other than the editor (Webwork's
`tom_md_browser`): the page, its shared components, the vendored `marked`,
`mermaid` and codicons, the protocol as data and `manifest.json` (bundle
version, protocol version, the tom_vscode commit it is built from, every file
with its sha256). Every `create_*_vsix` release of the extension writes it
(`scripts/md-browser-bundle.cjs publish`), reproducibly, and commits only that
folder. How a host pulls a copy, checks its version and shows the page:
[`md_browser/README.md`](md_browser/README.md).

## sqlite-vec extension

Tom Brain's memory store loads the [`sqlite-vec`](https://github.com/asg017/sqlite-vec)
extension for vector search and refuses to boot without it. The loadable
binaries are shipped here under `sqlite_vec/`, in the platform-tuple folders the
`SqliteVecBinaryResolver` expects (`MemoryConfig.sqliteVec.binariesRoot` points
at this `sqlite_vec/` directory):

```text
sqlite_vec/
├── darwin-arm64/vec0.dylib   # macOS Apple Silicon
├── darwin-x64/vec0.dylib     # macOS Intel
├── linux-x64/vec0.so
├── linux-arm64/vec0.so
└── win32-x64/vec0.dll
```

Version `0.1.9`, extracted from the upstream `*-loadable-*` release tarballs.

The upstream licence texts (MIT or Apache-2.0, at the user's choice) are in
`sqlite_vec/LICENSE-MIT` and `sqlite_vec/LICENSE-APACHE`.

## PDFium

The PDF editor of the office/PDF prototype (Tom Forge) loads PDFium over FFI
from here:

```text
pdfium/
└── darwin-arm64/
    ├── libpdfium.dylib        # ad-hoc signed (codesign -s -) when taken in
    ├── LICENSE                # the pdfium-binaries build scripts (MIT)
    ├── licenses/              # PDFium (BSD 3-Clause) and its third-party code
    └── pdfium.version.json    # release tag, the archive's SHA-256, date taken in
```

The library is the [pdfium-binaries](https://github.com/bblanchon/pdfium-binaries)
release `chromium/8152` (PDFium 159.0.8152.0), asset `pdfium-mac-arm64.tgz`,
the variant without V8 and XFA. Taking in a new release replaces the dylib,
`LICENSE`, `licenses/` and the version file together, re-signs the dylib, and
goes with new bindings in the package that uses it.

## What may go in

The rule (DP-204 (c) of the Tom Secrets Manager idea, 2026-11-12): a binary
may go in when its licence is not copyleft - BSD, MIT, Apache and the like,
licences that require no source to be published and bind nothing the binary is
combined with - whether its source repository is public or private; GPL and
other copyleft binaries stay out. Every binary has a row in [LICENSE](LICENSE)
naming its package, its source repository (a private one marked as such) and
its licence.

## Using the binaries without Dart

This repository is public so that a machine without a Dart SDK can use the
prebuilt programs: clone it (or download a platform folder) and put
`tom/<platform>/` on `PATH`, or let the VS Code extension's packaging take
`tom_bs` and `validate_codespecs` from here (see
[`tom_vscode_extension/README.md`](https://github.com/al-the-bear/tom_vscode/blob/main/tom_vscode_extension/README.md)
§ Private distribution). Each platform folder holds the latest build of the
host that builds that platform; the history is not kept (it was cleared when
the repository became public on 2026-11-09), so a refresh replaces the files.

The short names `bk` (buildkit), `ik` (issuekit) and `tk` (testkit) are
symlinks in the macOS and Linux folders. Windows checkouts have git symlinks
off, so `win32-x64/` carries launchers instead: `bk.cmd` / `ik.cmd` / `tk.cmd`
for cmd and PowerShell, and extensionless `bk` / `ik` / `tk` scripts for Git
Bash.

## Licence

These are compiled programs; each one is licensed under the licence of the
package it is built from, which is in that package's `LICENSE` file in its
source repository. None of them is under a copyleft licence (see "What may go
in"). [LICENSE](LICENSE) maps every binary to its package, source repository
(public or private) and licence (all BSD 3-Clause today), names the bundled
third-party code (sqlite-vec, MIT or Apache-2.0) and carries the BSD 3-Clause
licence of this repository's own scripts.

## Disclaimer

This software is provided "as is", without warranty of any kind, express or
implied, including but not limited to the warranties of merchantability and
fitness for a particular purpose. In no event shall the authors, copyright
holders or contributors be liable for any claim, damages or other liability
arising from, out of or in connection with the software or its use. This
section summarises the warranty and liability disclaimer of the licences;
the licence texts referred to in [LICENSE](LICENSE) govern.
