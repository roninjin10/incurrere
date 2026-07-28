#!/usr/bin/env bun

import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { defaultRoutesFile, emitRoutes, renderRoutes } from './codegen/emit.ts'

export interface CliIo {
  stdout: (message: string) => void
  stderr: (message: string) => void
}

const defaultIo: CliIo = {
  stdout: (message) => console.log(message),
  stderr: (message) => console.error(message),
}

function usage(): string {
  return `Usage:
  incurrere generate <dir>
  incurrere check <dir>`
}

async function readExisting(filePath: string): Promise<string> {
  try {
    return await readFile(filePath, 'utf8')
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return ''
    throw error
  }
}

interface DiffLine {
  prefix: ' ' | '+' | '-'
  value: string
}

function lines(source: string): string[] {
  if (source === '') return []
  const result = source.split('\n')
  if (result.at(-1) === '') result.pop()
  return result
}

function diffLines(actual: string[], expected: string[]): DiffLine[] {
  const lengths = Array.from({ length: actual.length + 1 }, () =>
    new Uint32Array(expected.length + 1),
  )

  for (let left = actual.length - 1; left >= 0; left--) {
    for (let right = expected.length - 1; right >= 0; right--) {
      lengths[left]![right] =
        actual[left] === expected[right]
          ? (lengths[left + 1]?.[right + 1] ?? 0) + 1
          : Math.max(lengths[left + 1]?.[right] ?? 0, lengths[left]?.[right + 1] ?? 0)
    }
  }

  const diff: DiffLine[] = []
  let left = 0
  let right = 0

  while (left < actual.length || right < expected.length) {
    if (left < actual.length && right < expected.length && actual[left] === expected[right]) {
      diff.push({ prefix: ' ', value: actual[left] ?? '' })
      left++
      right++
    } else if (
      right < expected.length &&
      (left >= actual.length ||
        (lengths[left]?.[right + 1] ?? 0) >= (lengths[left + 1]?.[right] ?? 0))
    ) {
      diff.push({ prefix: '+', value: expected[right] ?? '' })
      right++
    } else {
      diff.push({ prefix: '-', value: actual[left] ?? '' })
      left++
    }
  }

  return diff
}

export function formatDiff(actual: string, expected: string, filePath: string): string {
  const actualLines = lines(actual)
  const expectedLines = lines(expected)
  const body = diffLines(actualLines, expectedLines)
    .map(({ prefix, value }) => `${prefix}${value}`)
    .join('\n')

  return `--- ${filePath}
+++ ${filePath} (generated)
@@ -1,${actualLines.length} +1,${expectedLines.length} @@
${body}`
}

export async function runCli(args: readonly string[], io: CliIo = defaultIo): Promise<number> {
  const [command, directory, ...rest] = args
  if ((command !== 'generate' && command !== 'check') || !directory || rest.length > 0) {
    io.stderr(usage())
    return 1
  }

  const commandsDir = resolve(directory)
  const outFile = defaultRoutesFile(commandsDir)

  try {
    if (command === 'generate') {
      const result = await emitRoutes(commandsDir, outFile)
      io.stdout(`${result.changed ? 'Generated' : 'Unchanged'} ${result.outFile}`)
      return 0
    }

    const [actual, expected] = await Promise.all([
      readExisting(outFile),
      renderRoutes(commandsDir, outFile),
    ])
    if (actual === expected) {
      io.stdout(`Up to date ${outFile}`)
      return 0
    }

    io.stderr(`Generated routes are out of date:\n${formatDiff(actual, expected, outFile)}`)
    return 1
  } catch (error) {
    io.stderr(error instanceof Error ? error.message : String(error))
    return 1
  }
}

if (import.meta.main) process.exitCode = await runCli(process.argv.slice(2))
