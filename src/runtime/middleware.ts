import type {
  MiddlewareContext as IncurMiddlewareContext,
  MiddlewareHandler as IncurMiddlewareHandler,
} from 'incur'

const continuationContext = Symbol('incurrere.middleware.context')
const incurSentinel = Symbol.for('incur.sentinel')

export const middlewareContextKey = '__incurrere_context__'

export type MiddlewareContinuation<context extends object> = {
  readonly [continuationContext]: context
}

export type MiddlewareNext = <const context extends object = {}>(
  options?: { context?: context | undefined },
) => Promise<MiddlewareContinuation<context>>

export type MiddlewareContext<context extends object = Record<string, unknown>> = {
  agent: boolean
  command: string
  ctx: context
  displayName: string
  env: Record<string, unknown>
  error(message: string): never
  format: string
  formatExplicit: boolean
  globals: Record<string, unknown>
  name: string
  ok<const data>(value: data): never
  request?: Request | undefined
  version: string | undefined
}

export type MiddlewareHandler = (
  context: MiddlewareContext,
  next: MiddlewareNext,
) => unknown

declare const middlewareExtension: unique symbol

export type Middleware<context extends object = {}> = MiddlewareHandler & {
  readonly [middlewareExtension]: context
}

type ExtractContinuation<value> =
  value extends MiddlewareContinuation<infer context extends object> ? context : never

type HandlerContext<handler extends (...args: any[]) => any> =
  ExtractContinuation<Awaited<ReturnType<handler>>> extends infer context
    ? [context] extends [never]
      ? {}
      : context & object
    : {}

export function createMiddleware<
  const handler extends (context: MiddlewareContext, next: MiddlewareNext) => any,
>(handler: handler): Middleware<HandlerContext<handler>> {
  return handler as unknown as Middleware<HandlerContext<handler>>
}

export type MiddlewareExtension<middleware> =
  middleware extends Middleware<infer context extends object> ? context : {}

type UnionToIntersection<union> = (
  union extends unknown ? (value: union) => void : never
) extends (value: infer intersection) => void
  ? intersection
  : never

export type FoldMiddlewareContext<middlewares extends readonly Middleware<any>[]> =
  [middlewares[number]] extends [never]
    ? {}
    : UnionToIntersection<MiddlewareExtension<middlewares[number]>> & {}

export type MiddlewareBaseContext = Omit<MiddlewareContext, 'ctx'>

export async function composeMiddleware(
  middlewares: readonly Middleware<any>[],
  base: MiddlewareBaseContext,
  run: (context: Record<string, unknown>) => unknown,
): Promise<unknown> {
  const dispatch = async (
    index: number,
    context: Record<string, unknown>,
  ): Promise<unknown> => {
    const middleware = middlewares[index]
    if (!middleware) return run(context)

    return middleware(
      { ...base, ctx: context },
      ((options?: { context?: object }) =>
        dispatch(index + 1, {
          ...context,
          ...(options?.context ?? {}),
        })) as MiddlewareNext,
    )
  }

  return dispatch(0, {})
}

export function adaptMiddleware(middleware: Middleware<any>): IncurMiddlewareHandler {
  return async (context, next) => {
    const variables = context.var as Record<string, unknown>
    const current =
      (variables[middlewareContextKey] as Record<string, unknown> | undefined) ?? {}

    const result = await middleware(
      createIncurMiddlewareContext(context, current),
      (async (options?: { context?: object }) => {
        variables[middlewareContextKey] = {
          ...current,
          ...(options?.context ?? {}),
        }
        await next()
        return undefined as unknown as MiddlewareContinuation<object>
      }) as MiddlewareNext,
    )

    return result as void
  }
}

function createIncurMiddlewareContext(
  context: IncurMiddlewareContext,
  ctx: Record<string, unknown>,
): MiddlewareContext {
  return {
    agent: context.agent,
    command: context.command,
    ctx,
    displayName: context.displayName,
    env: context.env,
    error(message) {
      return context.error({ code: 'ERROR', message })
    },
    format: context.format,
    formatExplicit: context.formatExplicit,
    globals: context.globals,
    name: context.name,
    ok(value) {
      return { [incurSentinel]: 'ok', data: value } as never
    },
    request: context.request,
    version: context.version,
  }
}
