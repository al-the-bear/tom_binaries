# Tom AI VS Code extension — the latest VSIX

One VSIX per platform: take the one for the machine it is installed on. VS Code installs a VSIX only on the platform it was packed for (`vsce package --target`), and each carries only that platform's Dart binaries and build tools.

| Platform | Download | Size | Dart binaries | Build tools |
|---|---|---|---|---|
| win32-x64 | [`tom-ai-extension-win32-x64.vsix`](https://github.com/al-the-bear/tom_binaries/releases/download/vscode-extension-latest/tom-ai-extension-win32-x64.vsix) | 121.0 MiB | tom_bs (2026-12-05T16:12:26.291Z from 8cd78f80), tomspecs (2026-12-05T16:14:28.664Z from 869fc63c3ef2), md_export (2026-12-05T16:14:39.821Z) | buildkit, d4rtgen, reflectiongenerator, testkit, typst |
| linux-x64 | [`tom-ai-extension-linux-x64.vsix`](https://github.com/al-the-bear/tom_binaries/releases/download/vscode-extension-latest/tom-ai-extension-linux-x64.vsix) | 123.0 MiB | tom_bs (2026-12-05T15:39:35.393Z from 8cd78f80), tomspecs (2026-12-05T15:41:12.502Z from 869fc63c3ef2), md_export (2026-12-05T15:41:21.559Z) | buildkit, d4rtgen, reflectiongenerator, testkit, typst |
| darwin-arm64 | [`tom-ai-extension-darwin-arm64.vsix`](https://github.com/al-the-bear/tom_binaries/releases/download/vscode-extension-latest/tom-ai-extension-darwin-arm64.vsix) | 120.6 MiB | tom_bs (2026-12-05T10:27:09.765Z from 8cd78f80), tomspecs (2026-12-05T10:28:45.882Z from 869fc63c3ef2), md_export (2026-12-05T10:28:52.028Z) | buildkit, d4rtgen, reflectiongenerator, testkit, typst |

Install it with VS Code's command line (or *Extensions: Install from VSIX…*):

```sh
code --install-extension tom-ai-extension-<platform>.vsix
```

| | |
|---|---|
| Built from | tom_vscode `21afde1fed3e28a275924701ba981491954f7a8b` |
| Built at | 2026-12-05T18:20:03.179Z |
| Packed by | `create_all_vsix.sh` |

## Also in the release

- [`tom-ai-extension.vsix`](https://github.com/al-the-bear/tom_binaries/releases/download/vscode-extension-latest/tom-ai-extension.vsix) (95.9 MiB, updated 2026-11-11T18:54:23Z): an older single VSIX, no longer made — take the one for your platform above

Provider SDKs (Anthropic, Agent SDK) are not in the VSIX: the extension installs them on request (Provider SDKs page).
