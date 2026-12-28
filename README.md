# incurrere

**File-based routing for [incur](https://github.com/wevm/incur)** — Next.js ergonomics, TanStack-grade type safety, incur underneath.

> *incurrere* (Latin): "to run into" — the root of *incur*, and what your files do to become commands.

incur gives you typed, Zod-schema'd commands with TOON output, agent discovery, middleware, and an HTTP handler. incurrere adds a file-router on top — **your `commands/` folder *is* your CLI** — implemented as a Vite plugin, so routing happens entirely at build time and costs you nothing at runtime.

```
commands/
├── index.ts              → mycli            (root command)
├── deploy.ts             → mycli deploy
└── domains/
    ├── index.ts          → mycli domains    (group metadata + bare invocation)
    ├── list.ts           → mycli domains list
    └── add.ts            → mycli domains add
routes.gen.ts             → generated: manifest + type registry (never hand-edited)
```

**Pure file-based, zero redundancy.** A command file never states its own name or path — the file's location is the single source of truth. There is no path literal to maintain (TanStack Router needs one because `/posts/$postId` carries param types; incur paths carry none — positional args live in the Zod `args` schema, so the literal would be pure duplication).

## Install

```sh
bun add incurrere incur zod
bun add -d vite
```

```ts
// vite.config.ts
import { defineConfig } from 'vite'
import { incurrere } from 'incurrere/vite'

export default defineConfig({
  plugins: [incurrere({ commands: './commands' })],
})
```

## Quick start

**`commands/deploy.ts`** — one file, one command. Everything is a single `createCommand` call exported as `Command` (like TanStack's `Route` export):

```ts
import { createCommand, z } from 'incurrere'

export const Command = createCommand({
  description: 'Deploy an application',
  aliases: ['d'],
  args: z.object({
    env: z.enum(['staging', 'production']),
  }),
  options: z.object({
    force: z.boolean().optional().describe('Skip confirmation'),
  }),
  env: z.object({
    DEPLOY_TOKEN: z.string(),
  }),
  output: z.object({
    url: z.string(),
    duration: z.number(),
  }),
  async run(c) {
    // c.args, c.options, c.env: typed from the schemas above — zero annotations
    const url = `https://${c.args.env}.example.com`
    return c.ok({ url, duration: 3.2 })
  },
})
```

**`cli.ts`** — the whole entrypoint. The manifest is generated code, imported like any other module:

```ts
import { serve } from 'incurrere'
import { routes } from './routes.gen.ts'

serve('deployctl', {
  description: 'Deploy apps and manage domains',
  version: '1.0.0',
  routes,
})
```

Generate `routes.gen.ts` before starting the CLI. The command simulates a deployment locally and returns an example URL, so the dummy token below is sufficient.

```sh
bunx incurrere generate ./commands
bunx incurrere check ./commands
bun cli.ts deploy --llms
DEPLOY_TOKEN=demo bun cli.ts deploy production --force
DEPLOY_TOKEN=demo bun cli.ts deploy production --json
```

Everything incur gives you — `--format`, `--json`, `--llms`, `--schema`, TOON output, MCP — works unchanged: the manifest is folded into a regular `Cli.create().command()` tree at startup.

## Type safety: what infers from where

**Inside a command file, everything is local inference.** No codegen involved:

| You write | You get |
|---|---|
| `args` / `options` / `env` schemas | typed `c.args`, `c.options`, `c.env` in `run` |
| `output` schema | `run`'s return type checked against it |
| `middleware: [auth]` | typed `c.ctx` merged from the chain's context |

Middleware is explicit and lives anywhere — commands import what they use:

```ts
// lib/middleware.ts
import { createMiddleware } from 'incurrere'

export const auth = createMiddleware(async (c, next) => {
  const user = await getSession(process.env.DEPLOY_TOKEN ?? '')
  if (!user) return c.error('Not logged in. Run `deployctl login` first.')
  return next({ context: { user } })       // extends c.ctx downstream
})
```

```ts
// commands/domains/add.ts
import { auth } from '../../lib/middleware.ts'

export const Command = createCommand({
  middleware: [auth],
  async run(c) {
    c.ctx.user.id     // ✓ typed — inferred from the array, greppable, explicit
  },
})
```

Global middleware goes on `serve(..., { middleware: [timing] })`.

**Across files, the generated registry takes over.** The Vite plugin regenerates `routes.gen.ts` on every save; it's the runtime manifest *and* it augments the type registry:

```ts
// routes.gen.ts (excerpt — generated, do not edit)
declare module 'incurrere' {
  interface Register {
    '/deploy':       typeof import('./commands/deploy.ts')['Command']
    '/domains/list': typeof import('./commands/domains/list.ts')['Command']
    // ...
  }
}
```

Only the surfaces that genuinely need whole-CLI knowledge use it:

- **CTAs** — `c.cta('/domains/list', ...)`: path and args checked, so a renamed file turns every stale reference into a compile error.
- **Programmatic calls** — `createCaller(routes)` gives `await cli('/domains/add', { args: { name: 'acme.com' } })` with typed input *and* output per path. Perfect for tests.
- **HTTP** — `createCli(...).fetch` serves the same tree over HTTP (plus MCP); a typed fetch client comes from the same registry.

**No drift, by construction.** Manifest and registry are one generated file; `incurrere check ./commands` in CI (regenerate + diff) guarantees the types can never disagree with the folder.

## Scaffolding: create a file, get a command

Like TanStack Router's plugin, incurrere fills in new files: create an empty `commands/domains/verify.ts` and the watcher writes

```ts
import { createCommand, z } from 'incurrere'

export const Command = createCommand({
  description: 'TODO',
  async run(c) {},
})
```

and registers `deployctl domains verify` in `routes.gen.ts`. Prefix a file with `-` (e.g. `-verify.ts`) to keep the plugin's hands off while you draft; set `scaffold: false` to disable.

## Demos

Recorded with [VHS](https://github.com/charmbracelet/vhs) — tapes live in [`demos/`](./demos).

**Create a file, get a command** — touch an empty file, the plugin scaffolds it, `routes.gen.ts` updates, and the command is live:

![scaffold demo](./demos/scaffold.gif)

**Rename a file, types follow** — the registry regenerates and every stale `c.cta`/caller reference becomes a compile error:

![rename demo](./demos/rename.gif)

**Agent-native for free** — `--help`, TOON output, and `--llms` straight from incur:

![cli demo](./demos/cli.gif)

## Routing conventions

| File | Becomes |
|---|---|
| `commands/foo.ts` | `mycli foo` |
| `commands/foo/bar.ts` | `mycli foo bar` (nested `Cli` mounted as a group) |
| `commands/index.ts` | `mycli` with no arguments (root command) |
| `commands/foo/index.ts` | `mycli foo` invoked bare; also supplies the group's `description` |
| `-`-prefixed, `_`-prefixed, or `.test.` files | ignored (draft and share helpers freely) |

Filenames are kebab-cased as-is: `commands/dns-records.ts` → `mycli dns-records`. Command config carries the rest: `aliases: ['d']`, `isDefault: true`.

## How the Vite plugin works

1. **Scan + codegen.** Globs `commands/`, statically extracts per-file metadata (`description`, `aliases`, `isDefault`) with an AST pass — *without executing command modules* — and writes `routes.gen.ts`. File add/remove/rename regenerates it instantly in dev.
2. **Lazy by default.** Commands load only when invoked; `--help` and `--llms` render from extracted metadata. A 100-command CLI with heavy deps in one command starts as fast as a 2-command one. (This is the startup cost [pastel](https://github.com/vadimdemedes/pastel) pays — it eagerly imports every command file on every run.)
3. **Dev needs no build step.** `routes.gen.ts` is plain TypeScript — `bun cli.ts` just runs. Vite's role in dev is the watcher: regeneration and scaffolding on save.
4. **Build = static.** `vite build` resolves the manifest's imports into real chunks: tree-shakeable, single-file, `bun build --compile`-able to one binary. No assumed folder structure survives into the artifact.
5. **Adapters.** The manifest shape is host-agnostic: the incur adapter (~50 lines) folds it into `Cli.create().command()`. The same manifest could feed Hono routes or MCP tool lists — the router is generic; incurrere is "the incur adapter, batteries included."

## Why wrap instead of fork?

incurrere contains **no argument parsing, no help rendering, no output formatting** — it translates a directory tree into `Cli.create().command()` calls and generates types. Every incur feature and future release works automatically. Outgrow the conventions? Eject by writing the equivalent chained code; the command files don't change, only the entrypoint.

## Example project

See [`example/`](./example) for a complete CLI (`deployctl`): root command, nested groups, aliases, explicit typed middleware, env schemas, typed CTAs, and streaming.

## Prior art

- [TanStack Router](https://tanstack.com/router) — single-builder-call route files, generated registry, plugin scaffolding
- [pastel](https://github.com/vadimdemedes/pastel) — the folder conventions, minus the runtime scanning
- [incur](https://github.com/wevm/incur) — everything else

## License

MIT
