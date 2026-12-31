# Agent Guidelines

Bundle-specific rules for `@miorin/dsh-watched-sessions`, supplementing the enclosing workspace `AGENTS.md`,
`AGENTS.local.md`, `plugins/AGENTS.md`, and `.agents/skills/`.

## Scope

This bundle keeps watched sessions in a section above the session list.
Keep the native workspace membership, regular pin, filter, and ordering semantics when adapting the browser.

## Documentation and locales

- Read [DESIGN.md](DESIGN.md) before changing product behavior, and index implementation notes
  and verification records in [docs/README.md](docs/README.md).
- Screenshots are defined in `scripts/shots.mts`; refresh them with `npx @miorin/dsh-plugin-shots --write`.

## Structure and boundaries

- Match the section header’s layout and styling to `dsh-background-jobs-sidebar`,
  and its click cycle and attention criterion to `dsh-session-list-toggle`.
- Session order and the Watch Mode toggle are client view preferences; Watch Mode reads runtimes only
  from the Host’s authenticated `/api/watched-sessions/runtime` endpoint.

## Build, check, and format

- On checkout, first run `pnpm --dir ../../packages/dsh-client-preferences install --frozen-lockfile`
  to build the linked package, then `pnpm install --frozen-lockfile` here.
  Run `npm test`, `npm run check`, and `npm pack --dry-run --json` to verify.
