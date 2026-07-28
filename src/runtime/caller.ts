import { Parser } from 'incur'
import type { z } from 'zod'

import type {
  AnyObjectSchema,
  CommandOutput,
  OptionsSchemaOf,
  ArgsSchemaOf,
  Register,
} from './command.ts'
import { createCommandContext, createMiddlewareBaseContext, type Routes } from './adapter.ts'
import { composeMiddleware, type Middleware } from './middleware.ts'

const incurSentinel = Symbol.for('incur.sentinel')

type InputForSchema<key extends string, schema> =
  schema extends AnyObjectSchema
    ? {} extends z.input<schema>
      ? { [field in key]?: z.input<schema> | undefined }
      : { [field in key]: z.input<schema> }
    : { [field in key]?: never }

export type CallerInput<command> = InputForSchema<'args', ArgsSchemaOf<command>> &
  InputForSchema<'options', OptionsSchemaOf<command>>

export type CallerOptions = {
  env?: Record<string, string | undefined> | undefined
  middleware?: readonly Middleware<any>[] | undefined
  name?: string | undefined
}

type RegisteredPath = keyof Register & string

export type Caller = <const path extends RegisteredPath>(
  ...args: {} extends CallerInput<Register[path]>
    ? [path: path, input?: CallerInput<Register[path]>]
    : [path: path, input: CallerInput<Register[path]>]
) => Promise<CommandOutput<Register[path]>>

export function createCaller(_routes: Routes, options: CallerOptions = {}): Caller {
  const byPath = new Map(_routes.map((route) => [route.path, route]))
  const name = options.name ?? 'cli'

  return (async (path: string, input: { args?: unknown; options?: unknown } = {}) => {
    const route = byPath.get(path)
    if (!route) throw new Error(`Unknown route '${path}'`)

    const module = await route.load()
    const command = module.Command as any
    const args = command.args ? command.args.parse(input.args ?? {}) : {}
    const parsedOptions = command.options ? command.options.parse(input.options ?? {}) : {}
    const env = command.env
      ? Parser.parseEnv(command.env, options.env ?? process.env)
      : {}
    const variables: Record<string, unknown> = {}

    const baseContext = {
      agent: true,
      args,
      command: path.slice(1).replaceAll('/', ' '),
      displayName: name,
      env,
      error(error: {
        code: string
        exitCode?: number | undefined
        message: string
        retryable?: boolean | undefined
      }) {
        return { [incurSentinel]: 'error', ...error } as never
      },
      format: 'json',
      formatExplicit: true,
      globals: {},
      name,
      ok(data: unknown, meta: { cta?: unknown } = {}) {
        return { [incurSentinel]: 'ok', data, cta: meta.cta } as never
      },
      options: parsedOptions,
      request: undefined,
      var: variables,
      version: undefined,
    }

    const result = await composeMiddleware(
      [...(options.middleware ?? []), ...(command.middleware ?? [])],
      createMiddlewareBaseContext(baseContext),
      (ctx) => command.run(createCommandContext(baseContext, name, ctx)),
    )

    if (isSentinel(result)) {
      if (result[incurSentinel] === 'error') {
        const error = new Error(result.message)
        Object.assign(error, {
          code: result.code,
          exitCode: result.exitCode,
          retryable: result.retryable,
        })
        throw error
      }
      return command.output ? command.output.parse(result.data) : result.data
    }

    return command.output ? command.output.parse(result) : result
  }) as Caller
}

type SentinelResult =
  | {
      [incurSentinel]: 'ok'
      data: unknown
    }
  | {
      [incurSentinel]: 'error'
      code: string
      exitCode?: number | undefined
      message: string
      retryable?: boolean | undefined
    }

function isSentinel(value: unknown): value is SentinelResult {
  return typeof value === 'object' && value !== null && incurSentinel in value
}
