import { describe, expect, test } from 'bun:test'
import { cp, mkdir, mkdtemp, readFile, unlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { runCli } from '../src/bin.ts'
import {
  buildRoutesSource,
  collectRoutes,
  defaultRoutesFile,
  emitRoutes,
  renderRoutes,
} from '../src/codegen/emit.ts'
import {
  extractCommandMetadata,
  extractCommandMetadataFromFile,
} from '../src/codegen/extract.ts'
import { COMMAND_SCAFFOLD, scaffoldCommand } from '../src/codegen/scaffold.ts'
import { routePathFromFile, scanCommands } from '../src/codegen/scan.ts'
import { incurrere } from '../src/vite.ts'

const fixtures = resolve(import.meta.dir, 'fixtures')

async function temporaryDirectory(name: string): Promise<string> {
  return mkdtemp(join(tmpdir(), `incurrere-${name}-`))
}

async function eventually(check: () => boolean | Promise<boolean>): Promise<void> {
  for (let attempt = 0; attempt < 100; attempt++) {
    if (await check()) return
    await new Promise((resolve) => setTimeout(resolve, 5))
  }
  throw new Error('Timed out waiting for asynchronous plugin work')
}

describe('scanCommands', () => {
  test('applies command file conventions without changing kebab-case', async () => {
    const commandsDir = join(fixtures, 'scan/commands')
    const commands = await scanCommands(commandsDir)

    expect(commands.map(({ relativePath, routePath }) => [relativePath, routePath])).toEqual([
      ['.visible.ts', '/.visible'],
      ['deploy.ts', '/deploy'],
      ['dns-records.ts', '/dns-records'],
      ['domains/index.ts', '/domains'],
      ['domains/list.ts', '/domains/list'],
      ['index.ts', '/'],
    ])
    expect(commands.every(({ absolutePath }) => absolutePath.startsWith(commandsDir))).toBe(true)
  })

  test('maps index files to their containing route', () => {
    expect(routePathFromFile('index.ts')).toBe('/')
    expect(routePathFromFile('domains/index.ts')).toBe('/domains')
    expect(routePathFromFile('dns-records/list.ts')).toBe('/dns-records/list')
  })
})

describe('static metadata extraction', () => {
  test('does not execute a module with a top-level throw', async () => {
    const metadata = await extractCommandMetadataFromFile(join(fixtures, 'extract/throws.ts'))

    expect(metadata).toEqual({
      description: "Won't execute\nstatically",
      aliases: ['danger', 'boom'],
      isDefault: false,
    })
  })

  test('ignores decoys, comments, and dynamic values', () => {
    const metadata = extractCommandMetadata(`
      // export const Command = createCommand({ description: 'comment' })
      const fake = "createCommand({ description: 'string' })"
      const description = 'dynamic'
      export const Command = createCommand({
        description: 'prefix ' + description,
        aliases: ['ok', dynamicAlias],
        isDefault: true && dynamicDefault,
      })
    `)

    expect(metadata).toEqual({})
  })
})

describe('route emission', () => {
  test('is byte-stable, path-sorted, and matches the expected manifest', async () => {
    const fixtureDir = join(fixtures, 'emit')
    const outFile = join(fixtureDir, 'routes.gen.ts')
    const expected = await readFile(join(fixtureDir, 'routes.expected.txt'), 'utf8')
    const routes = await collectRoutes(join(fixtureDir, 'commands'))

    expect(await renderRoutes(join(fixtureDir, 'commands'), outFile)).toBe(expected)
    expect(buildRoutesSource([...routes].reverse(), outFile)).toBe(expected)
    expect(expected).not.toContain('middleware')
  })

  test('writes only when generated content changes', async () => {
    const directory = await temporaryDirectory('emit')
    await cp(join(fixtures, 'emit/commands'), join(directory, 'commands'), { recursive: true })
    const commandsDir = join(directory, 'commands')
    const outFile = join(directory, 'routes.gen.ts')

    expect((await emitRoutes(commandsDir, outFile)).changed).toBe(true)
    const first = await readFile(outFile, 'utf8')
    expect((await emitRoutes(commandsDir, outFile)).changed).toBe(false)
    expect(await readFile(outFile, 'utf8')).toBe(first)
  })

  test('never scans a custom output file inside the commands directory', async () => {
    const directory = await temporaryDirectory('nested-out')
    const commandsDir = join(directory, 'commands')
    await mkdir(commandsDir)
    await writeFile(
      join(commandsDir, 'hello.ts'),
      `export const Command = createCommand({ description: 'Hello' })\n`,
    )
    const outFile = join(commandsDir, 'routes.gen.ts')

    await emitRoutes(commandsDir, outFile)
    const second = await emitRoutes(commandsDir, outFile)

    expect(second.changed).toBe(false)
    expect(second.source).toContain("path: '/hello'")
    expect(second.source).not.toContain("path: '/routes.gen'")
  })
})

describe('CLI check', () => {
  test('detects drift, prints a diff, and does not rewrite the file', async () => {
    const directory = await temporaryDirectory('check')
    const commandsDir = join(directory, 'commands')
    await mkdir(commandsDir)
    await writeFile(
      join(commandsDir, 'hello.ts'),
      `export const Command = createCommand({ description: 'Say hello' })\n`,
    )
    await emitRoutes(commandsDir)

    const outFile = defaultRoutesFile(commandsDir)
    await writeFile(outFile, 'stale\n')
    const stdout: string[] = []
    const stderr: string[] = []
    const exitCode = await runCli(['check', commandsDir], {
      stdout: (message) => stdout.push(message),
      stderr: (message) => stderr.push(message),
    })

    expect(exitCode).toBe(1)
    expect(stdout).toEqual([])
    expect(stderr.join('\n')).toContain('Generated routes are out of date')
    expect(stderr.join('\n')).toContain('-stale')
    expect(stderr.join('\n')).toContain('+/* eslint-disable */')
    expect(await readFile(outFile, 'utf8')).toBe('stale\n')
  })
})

describe('scaffolding', () => {
  test('fills whitespace-only command files and preserves all other files', async () => {
    const directory = await temporaryDirectory('scaffold')
    const commandsDir = join(directory, 'commands')
    const empty = join(commandsDir, 'domains/verify.ts')
    const nonEmpty = join(commandsDir, 'existing.ts')
    const draft = join(commandsDir, '-draft.ts')
    await mkdir(dirname(empty), { recursive: true })
    await writeFile(empty, ' \n\t')
    await writeFile(nonEmpty, '// keep me\n')
    await writeFile(draft, '')

    expect(await scaffoldCommand(empty, commandsDir)).toBe(true)
    expect(await readFile(empty, 'utf8')).toBe(COMMAND_SCAFFOLD)
    expect(await scaffoldCommand(nonEmpty, commandsDir)).toBe(false)
    expect(await readFile(nonEmpty, 'utf8')).toBe('// keep me\n')
    expect(await scaffoldCommand(draft, commandsDir)).toBe(false)
    expect(await readFile(draft, 'utf8')).toBe('')
  })
})

describe('Vite plugin', () => {
  test('generates in lifecycle hooks and handles add, change, and unlink', async () => {
    const directory = await temporaryDirectory('vite')
    const commandsDir = join(directory, 'commands')
    await mkdir(commandsDir)
    await writeFile(
      join(commandsDir, 'existing.ts'),
      `export const Command = createCommand({ description: 'Existing' })\n`,
    )

    const plugin = incurrere({ commands: './commands' })
    await (
      plugin.configResolved as (config: { root: string }) => Promise<void>
    )({ root: directory })
    await (plugin.buildStart as () => Promise<void>)()

    const listeners: Partial<Record<'add' | 'change' | 'unlink', (path: string) => void>> = {}
    const watcher = {
      add: () => watcher,
      on: (event: 'add' | 'change' | 'unlink', listener: (path: string) => void) => {
        listeners[event] = listener
        return watcher
      },
    }
    const errors: string[] = []
    ;(plugin.configureServer as (server: unknown) => void)({
      watcher,
      config: { logger: { error: (message: string) => errors.push(message) } },
    })

    const added = join(commandsDir, 'added.ts')
    await writeFile(added, '')
    listeners.add?.(added)
    await eventually(async () => {
      const [command, routes] = await Promise.all([
        readFile(added, 'utf8'),
        readFile(join(directory, 'routes.gen.ts'), 'utf8'),
      ])
      return command === COMMAND_SCAFFOLD && routes.includes("path: '/added'")
    })

    await writeFile(
      added,
      `export const Command = createCommand({ description: 'Changed' })\n`,
    )
    listeners.change?.(added)
    await eventually(async () =>
      (await readFile(join(directory, 'routes.gen.ts'), 'utf8')).includes(
        "description: 'Changed'",
      ),
    )

    await unlink(added)
    listeners.unlink?.(added)
    await eventually(async () =>
      !(await readFile(join(directory, 'routes.gen.ts'), 'utf8')).includes("path: '/added'"),
    )
    expect(errors).toEqual([])
  })
})
