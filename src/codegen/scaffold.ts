import { readFile, writeFile } from 'node:fs/promises'
import { isAbsolute, relative, resolve, sep } from 'node:path'
import { isCommandFile } from './scan.ts'

export const COMMAND_SCAFFOLD = `import { createCommand, z } from 'incurrere'

export const Command = createCommand({
  description: 'TODO',
  async run(c) {},
})
`

function isInside(parent: string, child: string): boolean {
  const path = relative(resolve(parent), resolve(child))
  return path === '' || (!isAbsolute(path) && path !== '..' && !path.startsWith(`..${sep}`))
}

export async function scaffoldCommand(filePath: string, commandsDir?: string): Promise<boolean> {
  const absoluteFile = resolve(filePath)
  if (commandsDir && !isInside(commandsDir, absoluteFile)) return false

  const commandRelativePath = commandsDir
    ? relative(resolve(commandsDir), absoluteFile).replaceAll('\\', '/')
    : absoluteFile.split(/[\\/]/).at(-1) ?? ''
  if (!isCommandFile(commandRelativePath)) return false

  let source: string
  try {
    source = await readFile(absoluteFile, 'utf8')
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return false
    throw error
  }

  if (source.trim() !== '') return false
  await writeFile(absoluteFile, COMMAND_SCAFFOLD)
  return true
}

export const scaffold = scaffoldCommand
