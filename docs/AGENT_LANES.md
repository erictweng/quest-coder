# Agent lanes

This repository uses folder ownership to keep concurrent agents from editing the same files. `.agents/lanes.json` is the machine-readable source of truth. Its lane order is significant: the first matching path glob wins, and unmatched files are `shared`.

## Ownership

- `design`: `components/**`; visual app files, styles, fonts, icons, and styleguide; selected visual `lib` modules; `content/**`; documentation PNGs; PostCSS configuration.
- `backend`: Supabase; API and auth routes; backend/session/runner library modules; runner, browser runtime, and hidden packs; private-pack and privacy scripts.
- `deploy`: GitHub workflows; Vercel, container, cloud, environment-example, CI, and deployment files; robots, sitemap, and Next.js configuration.
- `eng`: remaining `lib/**`; shared tests and fixtures; Playwright configuration; provenance tooling; build maps.
- `shared`: any path that does not match a lane. Shared files require Eric's approval or coordination with the appropriate owner before editing.

If a task needs a file outside its lane, stop and ask. Do not edit the file, silently expand the task, or hand the edit to a subagent.

## Hotspots

Only one writer may hold a hotspot at a time:

- `package.json`
- `package-lock.json`
- `tsconfig.json`
- `next.config.ts`
- `supabase/migrations/**`
- `ARCHITECTURE.md`
- `DECISIONS.md`
- `README.md`
- `.nvmrc`
- `.python-version`

A lane assignment does not remove the hotspot lock requirement.

## Branches and handoff

- Name lane branches `agent/<lane>/<task>`.
- Agents never push or merge to `main`.
- Agents open pull requests as Eric (`erictweng`); only Eric merges them.
- Do not run `gh pr merge`.
- The repository pre-push hook blocks protected updates, branch deletion, and non-fast-forward updates. `QC_ALLOW_PROTECTED_PUSH=1` is a human-only emergency escape hatch for Eric; agents must never use it.

Hermes installs `.githooks/pre-push` after this change is merged. Do not change `core.hooksPath` from an agent task.

## Subagent scopes

Mode A is the default: a writing subagent works inside its parent lane worktree with an explicitly declared path scope that is a subset of the lane. Concurrent writing subagents must have disjoint scopes. Read-only research, review, and screenshot subagents receive no write scope.

Mode B creates a separate subagent worktree when work needs overlapping folders, long-running or risky parallel writes, or explicit isolation. Its branch is `agent/<lane>/<task>/sub-<name>`. The parent rebases it onto the parent branch and then fast-forwards it back; conflicts stop for human review and are never auto-resolved. Uncommitted work is backed up before cleanup.
