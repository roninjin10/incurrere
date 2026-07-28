import { isAbsolute, relative, resolve, sep } from 'node:path'
import type { Plugin, ResolvedConfig, ViteDevServer } from 'vite'
import { emitRoutes } from './codegen/emit.ts'
import { scaffoldCommand } from './codegen/scaffold.ts'
import { isCommandFile } from './codegen/scan.ts'

export interface IncurrereOptions {
  commands: string
  out?: string
  scaffold?: boolean
}

function isInside(parent: string, child: string): boolean {
  const path = relative(parent, child)
  return path === '' || (!isAbsolute(path) && path !== '..' && !path.startsWith(`..${sep}`))
}

export function incurrere(options: IncurrereOptions): Plugin {
  let commandsDir = ''
  let outFile = ''
  let server: ViteDevServer | undefined
  let queue = Promise.resolve()

  const reportError = (error: unknown) => {
    const message = error instanceof Error ? error.stack ?? error.message : String(error)
    if (server) server.config.logger.error(message)
    else console.error(message)
  }

  const enqueue = <Result>(work: () => Promise<Result>): Promise<Result> => {
    const result = queue.then(work, work)
    queue = result.then(
      () => undefined,
      () => undefined,
    )
    return result
  }

  const generate = () => emitRoutes(commandsDir, outFile)

  const resolvePaths = (config: ResolvedConfig) => {
    commandsDir = resolve(config.root, options.commands)
    outFile = options.out
      ? resolve(config.root, options.out)
      : resolve(commandsDir, '..', 'routes.gen.ts')
  }

  const isWatchedCommand = (filePath: string) => {
    if (resolve(filePath) === outFile) return false
    if (!isInside(commandsDir, filePath)) return false
    const commandPath = relative(commandsDir, filePath).replaceAll('\\', '/')
    return isCommandFile(commandPath)
  }

  return {
    name: 'incurrere',
    enforce: 'pre',

    async configResolved(config) {
      resolvePaths(config)
      await enqueue(generate)
    },

    async buildStart() {
      await enqueue(generate)
    },

    configureServer(viteServer) {
      server = viteServer
      viteServer.watcher.add(commandsDir)

      viteServer.watcher.on('add', (filePath) => {
        if (!isWatchedCommand(filePath)) return
        void enqueue(async () => {
          if (options.scaffold !== false) await scaffoldCommand(filePath, commandsDir)
          await generate()
        }).catch(reportError)
      })

      viteServer.watcher.on('unlink', (filePath) => {
        if (!isWatchedCommand(filePath)) return
        void enqueue(generate).catch(reportError)
      })

      viteServer.watcher.on('change', (filePath) => {
        if (!isWatchedCommand(filePath)) return
        void enqueue(generate).catch(reportError)
      })
    },
  }
}

export default incurrere
