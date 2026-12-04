# Release

How a version gets out, and what has to be checked by hand before it does. Spec: [docs/spec/v1.md](spec/v1.md), section 13.

## How a release is made

1. Every pull request that reaches the app sets a new `version` in `package.json` (SemVer; rules in [AGENTS.md](../AGENTS.md), checked by `.github/workflows/version.yml`). There is no tag to create by hand.
2. When the change reaches `main`, `.github/workflows/release.yml` checks whether a release exists for `v<version>`. If not, it creates the tag `v<version>` on that commit. A push to `main` with the release already in place does nothing.
3. The same workflow runs the same checks and installer build as the CI (`app.yml`, which includes the engine from `engine.yml`), then creates a **draft** GitHub Release with:
   - `learnit-setup-<version>.exe`, the NSIS installer;
   - `SHA256SUMS.txt`;
   - a build provenance attestation for both files.
4. Versions `0.x` are marked as pre-releases.
5. The author reviews the draft, runs the manual checks below, and publishes it. The workflow never publishes.

To check a downloaded installer:

```powershell
gh attestation verify .\learnit-setup-<version>.exe --repo paulo-valleriote/learnit
```

If a release fails the manual checks, do not publish. Delete the draft and the tag (`gh release delete v<version> --cleanup-tag --yes`), fix the problem and merge it to `main`: the push creates the tag and the draft again. To run the workflow without a push, use "Run workflow" (`workflow_dispatch`) on `main`.

## Manual checks

Run on Windows 11 x64, with the installed app, before publishing. The first version and any version that changes these areas need the full list.

Status for `0.1.0`: **not run yet**.

### Checklist 1: real Claude Code

Tracked in [#40](https://github.com/paulo-valleriote/learnit/issues/40). With the real `claude` signed in on the machine:

- the app opens;
- choosing a folder works;
- dictation works;
- Organize works;
- Slides work, including presenting them and exporting PDF (accented text and selectable text).

### Checklist 2: window, notes and dictation

Tracked in [#50](https://github.com/paulo-valleriote/learnit/issues/50). Run it when the area changes:

- real microphone; choosing another microphone; unplugging it during dictation;
- locking or suspending the PC during dictation;
- light, dark and narrow window widths;
- SmartScreen and Smart App Control on the downloaded installer;
- uninstall keeps notes and the dictation model, and the warning appears.

## Evaluations (section 12)

The generation evaluations (`avaliacao/`) run by hand, outside the CI, and only when what they measure changes: prompt, model, output schema or the tested version of Claude Code. A summary without note content is versioned with the result. A failed evaluation blocks the release.

Transcription (section 12) is also checked by hand when the model, whisper.cpp or the audio cut changes. The repository has no script for it yet, and recordings are not versioned.
