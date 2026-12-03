# Tom AI VS Code extension — the latest VSIX

One VSIX per platform: take the one for the machine it is installed on. VS Code installs a VSIX only on the platform it was packed for (`vsce package --target`), and each carries only that platform's Dart binaries and build tools.

| Platform | Download | Size | Dart binaries | Build tools |
|---|---|---|---|---|
| darwin-arm64 | [`tom-ai-extension-darwin-arm64.vsix`](https://github.com/al-the-bear/tom_binaries/releases/download/vscode-extension-latest/tom-ai-extension-darwin-arm64.vsix) | 119.2 MiB | tom_bs (2026-12-03T11:44:26.842Z from 59613527), tomspecs (2026-12-03T11:47:45.600Z from 7b59843121e5), md_export (2026-12-03T11:47:52.681Z) | buildkit, d4rtgen, reflectiongenerator, testkit, typst |

Install it with VS Code's command line (or *Extensions: Install from VSIX…*):

```sh
code --install-extension tom-ai-extension-<platform>.vsix
```

| | |
|---|---|
| Built from | tom_vscode `5961352750c1921935b028619731fa6cb2f06311` |
| Built at | 2026-12-03T11:49:08.765Z |
| Packed by | `create_macos_vsix.sh` |

## Also in the release

- [`tom-ai-extension.vsix`](https://github.com/al-the-bear/tom_binaries/releases/download/vscode-extension-latest/tom-ai-extension.vsix) (95.9 MiB, updated 2026-11-11T18:54:23Z): an older single VSIX, no longer made — take the one for your platform above

Provider SDKs (Anthropic, Agent SDK) are not in the VSIX: the extension installs them on request (Provider SDKs page).
