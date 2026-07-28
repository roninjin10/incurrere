import { resolve } from 'node:path'
import { glob } from 'tinyglobby'

export interface CommandFile {
  absolutePath: string
  relativePath: string
  routePath: string
}

function toPosixPath(path: string): string {
  return path.replaceAll('\\', '/')
}

export function isCommandFile(relativePath: string): boolean {
  const normalized = toPosixPath(relativePath)
  const segments = normalized.split('/')
  const filename = segments.at(-1) ?? ''

  return (
    normalized.endsWith('.ts') &&
    !normalized.endsWith('.d.ts') &&
    !filename.includes('.test.') &&
    segments.every((segment) => !segment.startsWith('-') && !segment.startsWith('_'))
  )
}

export function routePathFromFile(relativePath: string): string {
  const segments = toPosixPath(relativePath).replace(/\.ts$/, '').split('/')

  if (segments.at(-1) === 'index') segments.pop()
  return segments.length === 0 ? '/' : `/${segments.join('/')}`
}

function compareStrings(left: string, right: string): number {
  return left < right ? -1 : left > right ? 1 : 0
}

export async function scanCommands(commandsDir: string): Promise<CommandFile[]> {
  const absoluteCommandsDir = resolve(commandsDir)
  const matches = await glob('**/*.ts', {
    cwd: absoluteCommandsDir,
    dot: true,
    onlyFiles: true,
  })

  return matches
    .map(toPosixPath)
    .filter(isCommandFile)
    .sort(compareStrings)
    .map((relativePath) => ({
      absolutePath: resolve(absoluteCommandsDir, relativePath),
      relativePath,
      routePath: routePathFromFile(relativePath),
    }))
}

export const scan = scanCommands
