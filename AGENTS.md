## Agent skills

### Issue tracker

Issues and specs are tracked in GitHub Issues (`paulo-valleriote/learnit`) via the `gh` CLI; external PRs are not a triage surface. See `docs/agents/issue-tracker.md`.

### Triage labels

The five canonical triage roles use their default label strings. See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: `GLOSSARY.md` and `docs/adr/` at the repo root. See `docs/agents/domain.md`.

## Versioning

Every PR whose change reaches the installed app bumps the version inside the PR, with `npm version <x.y.z> --no-git-tag-version`. The PR title sets the level, and the `Versão` check enforces it:

| PR title | in `0.x` | from `1.0.0` |
|---|---|---|
| `fix:`, `refactor:`, `chore:`, `perf:`, other types (no behaviour change) | patch | patch |
| `feat:` (new or changed behaviour) | minor | minor |
| `!`, as in `feat!:` (breaking change) | minor | major |

- Pick the type by what the user sees: a changed behaviour is `feat:`, whatever the size of the diff.
- Breaking change: someone who updates loses something or has to migrate (incompatible format, removed feature, dropped platform or requirement). Stop and get the user's confirmation before marking `!`.
- Reaches the app: `src/` or `engine/` (tests excluded), `build/`, or `dependencies`, `build` or `electron` in `package.json`. Otherwise leave the version unchanged.
- `chore(release):` is the manual exception, used when the user asks for a bump such as `1.0.0`.
- Before merging, update the branch from `main` and recheck the version: another PR may have taken the number, and a check that already passed does not rerun.
- Never create a `v*` tag or publish a release: merging a new version to `main` creates the tag and a draft release (ADR 0003, `docs/release.md`).
