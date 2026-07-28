import { Cli as IncurCli } from 'incur'
import type { MiddlewareHandler as IncurMiddlewareHandler } from 'incur'

import type { AnyCommand, CommandConfig, CtaEntry } from './command.ts'
import {
  adaptMiddleware,
  composeMiddleware,
  middlewareContextKey,
  type Middleware,
  type MiddlewareBaseContext,
} from './middleware.ts'

export type RouteMeta = {
  aliases?: readonly string[] | undefined
  description?: string | undefined
  isDefault?: boolean | undefined
}

export type Route<
  path extends string = string,
  command extends AnyCommand = AnyCommand,
> = {
  load: () => Promise<{ Command: command }>
  meta: RouteMeta
  path: path
}

export type Routes = readonly Route[]

export function defineRoutes<const routes extends Routes>(value: routes): routes {
  return value
}

export type CreateCliOptions<routes extends Routes = Routes> = {
  description?: string | undefined
  middleware?: readonly Middleware<any>[] | undefined
  routes: routes
  version?: string | undefined
}

type LoadedRoute = {
  command: AnyCommand
  route: Route
}

type RouteNode = {
  children: Map<string, RouteNode>
  path: string
  route?: Route | undefined
  segment: string
}

const discoveryFlags = new Set([
  '--help',
  '-h',
  '--llms',
  '--llms-full',
  '--schema',
  '--version',
])

export function createCli<const routes extends Routes>(
  name: string,
  options: CreateCliOptions<routes>,
): IncurCli.Cli {
  const routeList = [...options.routes]
  const tree = createRouteTree(routeList)
  const loadCache = new Map<Route, Promise<LoadedRoute>>()
  const globalMiddleware = options.middleware ?? []

  const load = (route: Route) => {
    let pending = loadCache.get(route)
    if (!pending) {
      pending = route.load().then((module) => {
        if (!module || !module.Command)
          throw new Error(`Route '${route.path}' did not export a Command`)
        return { command: module.Command, route }
      })
      loadCache.set(route, pending)
    }
    return pending
  }

  const build = (selected?: LoadedRoute): IncurCli.Cli => {
    const rootDefinition = tree.route
      ? definitionForRoute(tree.route, name, globalMiddleware, load, selected)
      : undefined

    const cli = (
      rootDefinition
        ? IncurCli.create(name, {
            version: options.version,
            ...rootDefinition,
            description: options.description ?? rootDefinition.description,
          } as any)
        : IncurCli.create(name, {
            description: options.description,
            version: options.version,
          })
    ) as IncurCli.Cli

    mountChildren(cli, tree, {
      globalMiddleware,
      load,
      name,
      selected,
    })
    return cli
  }

  const cli = build()
  const metadataServe = cli.serve.bind(cli)
  const metadataFetch = cli.fetch.bind(cli)

  cli.serve = async (argv = process.argv.slice(2), serveOptions = {}) => {
    if (isDiscovery(argv)) return metadataServe(argv, serveOptions)

    const resolved = resolveRoute(routeList, argv)
    if (!resolved) return metadataServe(argv, serveOptions)

    const selected = await load(resolved.route)
    const hydrated = build(selected)
    return hydrated.serve(resolved.argv, serveOptions)
  }

  cli.fetch = async (request) => {
    const url = new URL(request.url)
    if (isFetchDiscovery(url.pathname)) return metadataFetch(request)

    const argv = url.pathname.split('/').filter(Boolean)
    const resolved = resolveRoute(routeList, argv)
    if (!resolved) return metadataFetch(request)

    const selected = await load(resolved.route)
    return build(selected).fetch(request)
  }

  return cli
}

export async function serve<const routes extends Routes>(
  name: string,
  options: CreateCliOptions<routes>,
): Promise<void> {
  return createCli(name, options).serve()
}

function createRouteTree(routes: Route[]): RouteNode {
  const root: RouteNode = {
    children: new Map(),
    path: '/',
    segment: '',
  }

  for (const route of routes) {
    if (!route.path.startsWith('/'))
      throw new Error(`Route path must start with '/': '${route.path}'`)

    const segments = splitPath(route.path)
    let node = root
    const prefix: string[] = []

    for (const segment of segments) {
      prefix.push(segment)
      let child = node.children.get(segment)
      if (!child) {
        child = {
          children: new Map(),
          path: `/${prefix.join('/')}`,
          segment,
        }
        node.children.set(segment, child)
      }
      node = child
    }

    if (node.route) throw new Error(`Duplicate route path '${route.path}'`)
    node.route = route
  }

  return root
}

function mountChildren(
  parent: IncurCli.Cli,
  node: RouteNode,
  options: {
    globalMiddleware: readonly Middleware<any>[]
    load: (route: Route) => Promise<LoadedRoute>
    name: string
    selected?: LoadedRoute | undefined
  },
) {
  for (const child of node.children.values()) {
    const selectedHere = options.selected?.route.path === child.path

    if (child.children.size > 0 && !selectedHere) {
      const group = IncurCli.create(child.segment, {
        description: child.route?.meta.description,
      })
      mountChildren(group, child, options)
      parent.command(group)
      continue
    }

    if (!child.route) continue
    parent.command(
      child.segment,
      definitionForRoute(
        child.route,
        options.name,
        options.globalMiddleware,
        options.load,
        options.selected,
      ) as any,
    )
  }
}

function definitionForRoute(
  route: Route,
  name: string,
  globalMiddleware: readonly Middleware<any>[],
  load: (route: Route) => Promise<LoadedRoute>,
  selected?: LoadedRoute,
) {
  if (selected?.route === route)
    return createIncurDefinition(route, selected.command, name, globalMiddleware)

  return {
    aliases: route.meta.aliases ? [...route.meta.aliases] : undefined,
    description: route.meta.description,
    async run(context: any) {
      const loaded = await load(route)
      return runLoadedCommand(loaded.command, context, name, globalMiddleware)
    },
  }
}

function createIncurDefinition(
  route: Route,
  command: AnyCommand,
  name: string,
  globalMiddleware: readonly Middleware<any>[],
) {
  const config = command as CommandConfig<any, any, any, any, any>
  const {
    aliases: _aliases,
    isDefault: _isDefault,
    middleware = [],
    run,
    ...definition
  } = config

  const middlewares = [...globalMiddleware, ...middleware]

  return {
    ...definition,
    aliases: route.meta.aliases ? [...route.meta.aliases] : undefined,
    description: route.meta.description ?? config.description,
    middleware: middlewares.map(adaptMiddleware) as IncurMiddlewareHandler[],
    run(context: any) {
      return run.call(config, createCommandContext(context, name))
    },
  }
}

async function runLoadedCommand(
  command: AnyCommand,
  context: any,
  name: string,
  globalMiddleware: readonly Middleware<any>[],
) {
  const config = command as CommandConfig<any, any, any, any, any>
  const base = createMiddlewareBaseContext(context)
  const middlewares = [...globalMiddleware, ...(config.middleware ?? [])]

  return composeMiddleware(middlewares, base, (ctx) =>
    config.run(createCommandContext(context, name, ctx)),
  )
}

export function createCommandContext(
  context: any,
  name: string,
  explicitContext?: Record<string, unknown>,
) {
  const ctx =
    explicitContext ??
    ((context.var?.[middlewareContextKey] as Record<string, unknown> | undefined) ?? {})

  return {
    ...context,
    ctx,
    cta(path: string, extra: Omit<CtaEntry, 'command'> = {}) {
      const suffix = splitPath(path).join(' ')
      return {
        command: suffix ? `${name} ${suffix}` : name,
        ...extra,
      }
    },
    error(message: string) {
      return context.error({ code: 'ERROR', message })
    },
    ok(value: unknown, options?: { cta?: readonly CtaEntry[] | undefined }) {
      return context.ok(value, {
        cta: options?.cta ? { commands: [...options.cta] } : undefined,
      })
    },
  }
}

export function createMiddlewareBaseContext(context: any): MiddlewareBaseContext {
  const incurSentinel = Symbol.for('incur.sentinel')

  return {
    agent: context.agent ?? true,
    command: context.command ?? '',
    displayName: context.displayName ?? context.name ?? '',
    env: context.env ?? {},
    error(message) {
      return (context.error
        ? context.error({ code: 'ERROR', message })
        : ({ [incurSentinel]: 'error', code: 'ERROR', message } as never)) as never
    },
    format: context.format ?? 'json',
    formatExplicit: context.formatExplicit ?? true,
    globals: context.globals ?? {},
    name: context.name ?? '',
    ok(value) {
      return (context.ok
        ? context.ok(value)
        : ({ [incurSentinel]: 'ok', data: value } as never)) as never
    },
    request: context.request,
    version: context.version,
  }
}

function resolveRoute(
  routes: Route[],
  argv: string[],
): { argv: string[]; route: Route } | undefined {
  const filtered = stripExecutionFlags(argv)
  const firstFlag = filtered.findIndex((token) => token.startsWith('-'))
  const commandTokens = firstFlag === -1 ? filtered : filtered.slice(0, firstFlag)
  const candidates = routes
    .filter((route) => route.path !== '/')
    .flatMap((route) => {
      const canonical = splitPath(route.path)
      const paths = [canonical]
      for (const alias of route.meta.aliases ?? [])
        paths.push([...canonical.slice(0, -1), alias])
      return paths.map((tokens) => ({ route, tokens }))
    })
    .sort((a, b) => b.tokens.length - a.tokens.length)

  for (const candidate of candidates) {
    if (
      candidate.tokens.every((token, index) => commandTokens[index] === token) &&
      candidate.tokens.length <= commandTokens.length
    )
      return { argv, route: candidate.route }
  }

  for (const route of routes) {
    if (!route.meta.isDefault || route.path === '/') continue
    const segments = splitPath(route.path)
    const parent = segments.slice(0, -1)
    if (
      parent.length === commandTokens.length &&
      parent.every((token, index) => commandTokens[index] === token)
    ) {
      const insertion = segments.at(-1)!
      return {
        argv: [...argv.slice(0, parent.length), insertion, ...argv.slice(parent.length)],
        route,
      }
    }
  }

  const root = routes.find((route) => route.path === '/')
  return root ? { argv, route: root } : undefined
}

function isDiscovery(argv: string[]) {
  return (
    process.env.COMPLETE !== undefined ||
    argv.some((token) => discoveryFlags.has(token)) ||
    argv.includes('--mcp')
  )
}

function isFetchDiscovery(pathname: string) {
  return (
    pathname === '/mcp' ||
    pathname === '/openapi.json' ||
    pathname === '/openapi.yml' ||
    pathname === '/openapi.yaml' ||
    pathname.startsWith('/.well-known/')
  )
}

function splitPath(path: string) {
  return path.split('/').filter(Boolean)
}

function stripExecutionFlags(argv: string[]) {
  const withoutValue = new Set(['--full-output', '--json', '--token-count'])
  const withValue = new Set([
    '--filter-output',
    '--format',
    '--token-limit',
    '--token-offset',
  ])
  const result: string[] = []

  for (let index = 0; index < argv.length; index++) {
    const token = argv[index]!
    if (withoutValue.has(token)) continue
    if (withValue.has(token)) {
      index++
      continue
    }
    if ([...withValue].some((flag) => token.startsWith(`${flag}=`))) continue
    result.push(token)
  }

  return result
}
