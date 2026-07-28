# Contributing

## Repo layout

```
src/                  # the library (root package `incurrere`)
  index.ts            # public exports
  runtime/            # createCommand, createMiddleware, adapter, createCaller
  codegen/            # scan, extract, emit, scaffold
  vite.ts             # Vite plugin
  bin.ts              # `incurrere generate|check <dir>` CLI
test/                 # bun tests (+ fixtures/ for codegen)
example/              # deployctl e2e fixture (file:.. workspace member)
e2e.sh                # end-to-end definition of done
```

SPEC.md pins internals; README.md documents user-facing behavior. Both are authoritative.

## Commands

```sh
bun install
bun test                               # unit tests
bunx tsc --noEmit                      # typecheck src + example
bun src/bin.ts generate example/commands   # regenerate example/routes.gen.ts
bun src/bin.ts check example/commands      # drift check (exits 1 on diff)
bash e2e.sh                            # full e2e
```

## routes.gen.ts is generated — never hand-edit it

`example/routes.gen.ts` is emitted by the codegen from the `commands/` folder. Edit command files, then run `bun src/bin.ts generate example/commands` and commit the result. CI runs `bun src/bin.ts check example/commands` (regenerate + diff) and fails on drift.

## File ownership (agent swarm convention)

Work in this repo is parallelized across agents with strict file ownership: **only create or edit files you own**; treat everything else as read-only, even if it looks wrong — flag it instead. Ownership is assigned per task (e.g. `src/`, `test/`, `example/`, docs, CI each have an owner). Overlapping edits to shared files are resolved by the coordinator, not by editing outside your lane.

## Style

Match `example/`: semicolon-free, single quotes, 2-space indent. Bun for everything; lean deps.
