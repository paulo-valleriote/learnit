# learn it

Study notes you write or dictate, kept on your computer.

Two AI actions, both optional: **Organize** (an organized version of a subject, with its notes) and **Slides** (review slides, presented full screen or exported to PDF). Writing, dictating and reading work without them.

- Platform: Windows 11 x64. Windows 10 is not guaranteed; ARM64 is not supported.
- Notes stay in a folder on your computer. There is no account, no backend and no telemetry.
- The only network request is an optional check for new versions: once a day, when learn it opens, it asks GitHub Releases for the published releases and shows a link if there is a newer one. It downloads and installs nothing, and you can turn it off in Settings.
- Dictation is in Portuguese only. Its model (about 514 MB) is downloaded on first use, after you confirm.
- The AI actions use the Claude Code installed on your computer, with your own account. Without it, they are unavailable.

## About the Claude Code integration

- learn it is not affiliated with Anthropic.
- Anthropic has not confirmed this use of Claude Code.
- Each person uses their own Claude account; learn it has no account of its own.
- This may stop working at any time, for example if Claude Code or the account terms change.
- Content protection in the AI actions depends on the model. It is not a guarantee.

## Install

Download `learnit-setup-<version>.exe` from [GitHub Releases](https://github.com/paulo-valleriote/learnit/releases). GitHub Releases is the only place the app is distributed. Releases start as drafts and are published by hand, so a release you see is one the author has checked.

- The installer is not code-signed. Windows SmartScreen may warn you, and Smart App Control may block it.
- It installs per user, in `%LOCALAPPDATA%`; no administrator rights.
- Uninstalling keeps your notes and the dictation model. The uninstaller says so. Delete them by hand if you want them gone.

### Check the download

Each release has `SHA256SUMS.txt` and a build provenance attestation. In PowerShell, in the folder with the files:

```powershell
Get-FileHash .\learnit-setup-<version>.exe -Algorithm SHA256
gh attestation verify .\learnit-setup-<version>.exe --repo paulo-valleriote/learnit
```

## Licenses

learn it is MIT licensed; see [LICENSE](LICENSE). The components it distributes (Electron, whisper.cpp and the others) and their licenses are listed in `THIRD_PARTY_NOTICES.md`, which opens from **Help > Licenses** in the app (as `THIRD_PARTY_NOTICES.txt`, next to the `.md` copy).

## Development

The code lives in WSL; the app is built and run from the Windows disk. Node 24 on both sides.

```sh
npm test                 # unit and integration tests, in WSL
npm run typecheck
npm run win              # copy to Windows, build and open (LEARNIT_WIN_DIR sets the destination)
npm run win -- e2e       # Playwright against the app, on Windows
npm run win -- package   # NSIS installer in release/, on Windows
```

The Windows engine (`whisper-server`) is built by `scripts/build-whisper.ps1` for development; releases use the engine built by CI. See [docs/release.md](docs/release.md).

## Support and contributions

Issues are on [GitHub Issues](https://github.com/paulo-valleriote/learnit/issues), with no response time promised. Pull requests come with no promise of review.

## Specification

[docs/spec/v1.md](docs/spec/v1.md) describes what v1 does and why. Vocabulary is in [GLOSSARY.md](GLOSSARY.md).
