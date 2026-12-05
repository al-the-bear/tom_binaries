# Tom AI VS Code Extension Release Download Page

The Tom AI extension for Visual Studio Code, one VSIX per platform and version.

The same page as a web page: <https://al-the-bear.github.io/tom_binaries/>.

## Installing

- In VS Code: open the Extensions view, its `…` menu, **Install from VSIX…**, and pick the file — or `code --install-extension tom-ai-extension-<platform>.vsix`.
- An installed Tom AI extension is replaced (an older or a newer version alike); VS Code then asks to reload.
- Each VSIX is for one platform: take the one of the machine it is installed on.
- The provider SDKs (Anthropic, Claude Agent SDK) are not in the VSIX: the extension installs them on request (its Provider SDKs page).

## Versions

| Version | Released | macOS (Apple Silicon) | Linux (x64) | Windows (x64) |
|---|---|---|---|---|
| **0.2.1** (latest) | 2026-12-05 | [`tom-ai-extension-darwin-arm64.vsix`](https://github.com/al-the-bear/tom_binaries/releases/download/vscode-extension-v0.2.1/tom-ai-extension-darwin-arm64.vsix) (120.6 MiB) | [`tom-ai-extension-linux-x64.vsix`](https://github.com/al-the-bear/tom_binaries/releases/download/vscode-extension-v0.2.1/tom-ai-extension-linux-x64.vsix) (123.0 MiB) | [`tom-ai-extension-win32-x64.vsix`](https://github.com/al-the-bear/tom_binaries/releases/download/vscode-extension-v0.2.1/tom-ai-extension-win32-x64.vsix) (121.0 MiB) |
| **0.2.0** | 2026-12-05 | [`tom-ai-extension-darwin-arm64.vsix`](https://github.com/al-the-bear/tom_binaries/releases/download/vscode-extension-v0.2.0/tom-ai-extension-darwin-arm64.vsix) (120.7 MiB) | [`tom-ai-extension-linux-x64.vsix`](https://github.com/al-the-bear/tom_binaries/releases/download/vscode-extension-v0.2.0/tom-ai-extension-linux-x64.vsix) (123.0 MiB) | [`tom-ai-extension-win32-x64.vsix`](https://github.com/al-the-bear/tom_binaries/releases/download/vscode-extension-v0.2.0/tom-ai-extension-win32-x64.vsix) (121.0 MiB) |

Every version is also a GitHub release of this repository (`vscode-extension-v<version>`); the newest build is the release `vscode-extension-latest`.
