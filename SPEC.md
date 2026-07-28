# incurrere implementation spec (v0.2 — FINAL API)

Ground truth for all agents. The npm package `incur@0.4.20` is the real dependency —
**read its source in `node_modules/incur/src/` (Cli.ts, middleware.ts, Register.ts, Fetch.ts) before writing adapter code.** Never invent incur APIs. Zod v4. README.md documents the user-facing behavior and is authoritative for semantics; this file pins internals.

## FINAL API DECISIONS (v0.2 — supersedes anything else you've seen)

- **NO path literals anywhere in user code.** `createCommand({...})` — single call, no currying, no path argument. File location alone determines the command name.
- Command files export `export const Command = createCommand({...})` — fixed named export `Command` (like TanStack's `Route`). No default export.
- `aliases?: string[]` and `isDefault?: boolean` live INSIDE the config. No loose exports.
- **Middleware is explicit**: `createMiddleware(handler)` exported from anywhere (e.g. `lib/middleware.ts`), listed per-command as `middleware: [auth]`. Context via `next({ context: {...} })` → typed `c.ctx` in run, inferred from the middleware array generics. NO `_middleware.ts` convention, NO RegisterMiddleware, NO path-scoped middleware resolution. Global middleware: `serve(name, { middleware: [...] })`.
- Registry (`interface Register`) keys are derived paths (`'/domains/add'`), values `typeof import(file)['Command']`. Used ONLY by: `c.cta(path, extra?)`, `createCaller`, HTTP client typing.
- routes.gen.ts shape: see `example/routes.gen.ts` — `defineRoutes([{path, meta:{description, aliases?, isDefault?}, load}])` + `declare module 'incurrere' { interface Register {...} }`. No middleware section.

## Repo layout (root package `incurrere`, example is a `file:..` workspace member)

```
src/
  index.ts              # exports: createCommand, createMiddleware, defineRoutes, serve, createCli, createCaller, Register, z (re-export from incur)
  runtime/command.ts    # createCommand + types
  runtime/middleware.ts # createMiddleware + chain composition (wrap each run; ordered outermost-first: serve-level then command-level)
  runtime/adapter.ts    # routes -> incur Cli tree (Cli.create/.command, nested groups via mounted Cli.create, lazy load() in thin run wrappers, help/description from meta so no user module loads for --help)
  runtime/caller.ts     # createCaller(routes, opts?) -> typed (path, input) => output
  vite.ts               # incurrere({commands, out?, scaffold?}) Vite plugin
  codegen/scan.ts       # glob commands dir (tinyglobby), conventions: index files, ignore -/_ prefixed + .test. + .d.ts, kebab as-is
  codegen/extract.ts    # STATIC extraction of description/aliases/isDefault from the createCommand config object literal (regex/AST — NEVER import user modules)
  codegen/emit.ts       # deterministic routes.gen.ts (stable sort by path, ./ imports with .ts ext, header comment, write only on change)
  codegen/scaffold.ts   # empty/whitespace-only new .ts file in commands dir -> write boilerplate (see README "Scaffolding"); never touch non-empty files
  bin.ts                # bun-shebang CLI: `incurrere generate <dir>`, `incurrere check <dir>` (emit to string, diff vs disk, exit 1 + diff on drift)
test/                   # bun tests; test/fixtures/ for codegen fixture trees
example/                # the e2e fixture — ALREADY CORRECT, matches final API; make it compile and run, do not redesign it
e2e.sh                  # see Definition of done
```

## Runtime notes

- `run(c)` context: build on incur's real run context (verify in Cli.ts). Our wrapper adds `c.ctx` (merged middleware context), `c.cta(path, {args?, options?, description?})` (returns incur CTA entry, typed via Register; runtime = format `'<cliname> domains list'` string from path), and `c.ok(value, {cta})`/`c.error(message)` if incur lacks direct equivalents — map onto incur's actual result/error/cta mechanisms (check how command config or return envelope carries ctas; degrade by dropping ctas rather than faking incur APIs).
- Middleware handler signature: `(c, next) => result` where `next(opts?: { context?: object })` runs the rest of the chain; not calling next short-circuits. Type-level: `createMiddleware` captures the context-extension type; `createCommand` folds the `middleware` tuple's extensions (intersection, in order) into `c.ctx`.
- Streaming: pass through incur's `async *run` support unchanged.
- `createCaller(routes)`: loads the module via the manifest, composes middleware, parses input through schemas, returns `z.output` of the command's output schema.
- Root `/` command: if incur can't attach a run to a multi-command CLI root, register nothing for `/` and note the limitation in a comment (help still shows).

## Vite plugin

- generate on `configResolved`/`buildStart`; in dev watch add/unlink/change of the commands dir; also run scaffold on add of empty files. `out` defaults to `<commands>/../routes.gen.ts`.
- No literal rewriting (there are no literals).

## Definition of done (e2e.sh, run from root)

1. `bun install`
2. `bun src/bin.ts generate example/commands` produces exactly the committed `example/routes.gen.ts` (`git diff --exit-code example/routes.gen.ts`)
3. `bunx tsc --noEmit` clean for src + example; type tests assert: `c.ctx.user` typed in domains/add, `c.cta('/bogus')` is a type error, caller output typed
4. `bun example/cli.ts --help` lists commands with descriptions WITHOUT executing command modules
5. `DEPLOY_TOKEN=x bun example/cli.ts domains list` prints TOON incl. acme.com; without DEPLOY_TOKEN exits nonzero with the login message
6. `bun example/cli.ts deploy staging` (with DEPLOY_TOKEN) returns url; `deploy production` without --force exits nonzero
7. `cd example && bunx vite build` succeeds; `bun example/dist/cli.js domains list` works (single artifact, no fs scanning)
8. `bun test` passes (runtime + codegen suites)

## Style

Match example/: semicolon-free, single quotes, 2-space. Lean deps (incur, zod peer, tinyglobby; vite peer). Bun for tests.
