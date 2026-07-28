import type { z } from 'zod'

import type { FoldMiddlewareContext, Middleware } from './middleware.ts'

const commandTypes = Symbol('incurrere.command.types')

export interface Register {}

export type AnyObjectSchema = z.ZodObject<any>
export type AnyOutputSchema = z.ZodType

type InferObject<schema extends AnyObjectSchema | undefined> =
  schema extends AnyObjectSchema ? z.output<schema> : {}

type InferOutput<schema extends AnyOutputSchema | undefined> =
  schema extends AnyOutputSchema ? z.output<schema> : unknown

export type CommandTypeInfo = {
  args: AnyObjectSchema | undefined
  env: AnyObjectSchema | undefined
  middleware: readonly Middleware<any>[]
  options: AnyObjectSchema | undefined
  output: AnyOutputSchema | undefined
}

export type TypesOf<command> =
  command extends { readonly [commandTypes]: infer types extends CommandTypeInfo } ? types : never

export type ArgsSchemaOf<command> = TypesOf<command>['args']
export type EnvSchemaOf<command> = TypesOf<command>['env']
export type OptionsSchemaOf<command> = TypesOf<command>['options']
export type OutputSchemaOf<command> = TypesOf<command>['output']

export type CommandArgs<command> =
  ArgsSchemaOf<command> extends AnyObjectSchema ? z.output<ArgsSchemaOf<command>> : {}

export type CommandOptions<command> =
  OptionsSchemaOf<command> extends AnyObjectSchema ? z.output<OptionsSchemaOf<command>> : {}

export type CommandOutput<command> =
  OutputSchemaOf<command> extends AnyOutputSchema ? z.output<OutputSchemaOf<command>> : unknown

type RegisteredPath = Exclude<keyof Register & string, '/'>
type CtaPath = RegisteredPath | '/'

export type CtaExtra<path extends RegisteredPath> = {
  args?: Partial<CommandArgs<Register[path]>> | undefined
  description?: string | undefined
  options?: Partial<CommandOptions<Register[path]>> | undefined
}

export type CtaEntry = {
  args?: Record<string, unknown> | undefined
  command: string
  description?: string | undefined
  options?: Record<string, unknown> | undefined
}

export type CommandContext<
  args extends AnyObjectSchema | undefined,
  env extends AnyObjectSchema | undefined,
  options extends AnyObjectSchema | undefined,
  output extends AnyOutputSchema | undefined,
  middlewares extends readonly Middleware<any>[],
> = {
  agent: boolean
  args: InferObject<args>
  cta<const path extends string>(
    path: path extends CtaPath ? path : never,
    extra?: path extends RegisteredPath
      ? CtaExtra<NoInfer<path>>
      : path extends '/'
        ? {
            args?: Record<string, unknown> | undefined
            description?: string | undefined
            options?: Record<string, unknown> | undefined
          }
        : never,
  ): CtaEntry
  ctx: FoldMiddlewareContext<middlewares>
  displayName: string
  env: InferObject<env>
  error(message: string): never
  format: string
  formatExplicit: boolean
  globals: Record<string, unknown>
  name: string
  ok(
    value: InferOutput<output>,
    options?: { cta?: readonly CtaEntry[] | undefined },
  ): never
  options: InferObject<options>
  request?: Request | undefined
  var: Record<string, unknown>
  version: string | undefined
}

export type CommandRunReturn<output extends AnyOutputSchema | undefined> =
  | InferOutput<output>
  | Promise<InferOutput<output>>
  | AsyncGenerator<InferOutput<output>, unknown, unknown>

export type CommandConfig<
  args extends AnyObjectSchema | undefined = undefined,
  env extends AnyObjectSchema | undefined = undefined,
  options extends AnyObjectSchema | undefined = undefined,
  output extends AnyOutputSchema | undefined = undefined,
  middlewares extends readonly Middleware<any>[] = readonly [],
> = {
  alias?: options extends AnyObjectSchema
    ? Partial<Record<keyof z.output<options>, string>>
    : Record<string, string> | undefined
  aliases?: readonly string[] | undefined
  args?: args | undefined
  description?: string | undefined
  destructive?: boolean | undefined
  env?: env | undefined
  examples?: readonly {
    args?: args extends AnyObjectSchema ? Partial<z.output<args>> | undefined : undefined
    description?: string | undefined
    options?: options extends AnyObjectSchema ? Partial<z.output<options>> | undefined : undefined
  }[]
  format?: 'toon' | 'json' | 'yaml' | 'md' | 'jsonl' | undefined
  hint?: string | undefined
  isDefault?: boolean | undefined
  middleware?: middlewares | undefined
  mcp?:
    | false
    | {
        annotations?: Record<string, unknown> | undefined
        description?: string | undefined
        instructions?: string | undefined
        name?: string | undefined
      }
    | undefined
  options?: options | undefined
  output?: output | undefined
  outputPolicy?: 'agent-only' | 'all' | undefined
  run(
    context: CommandContext<args, env, options, output, middlewares>,
  ): CommandRunReturn<output>
  usage?: readonly {
    args?: args extends AnyObjectSchema
      ? Partial<Record<keyof z.output<args>, true>> | undefined
      : undefined
    options?: options extends AnyObjectSchema
      ? Partial<Record<keyof z.output<options>, true>> | undefined
      : undefined
    prefix?: string | undefined
    suffix?: string | undefined
  }[]
}

export type Command<
  args extends AnyObjectSchema | undefined = undefined,
  env extends AnyObjectSchema | undefined = undefined,
  options extends AnyObjectSchema | undefined = undefined,
  output extends AnyOutputSchema | undefined = undefined,
  middlewares extends readonly Middleware<any>[] = readonly [],
> = {
  aliases?: readonly string[] | undefined
  args?: args | undefined
  description?: string | undefined
  env?: env | undefined
  isDefault?: boolean | undefined
  middleware?: middlewares | undefined
  options?: options | undefined
  output?: output | undefined
  run(context: any): unknown
  readonly [commandTypes]: {
    args: args
    env: env
    middleware: middlewares
    options: options
    output: output
  }
}

export type AnyCommand = Command<any, any, any, any, any>

export function createCommand<
  const args extends AnyObjectSchema | undefined = undefined,
  const env extends AnyObjectSchema | undefined = undefined,
  const options extends AnyObjectSchema | undefined = undefined,
  const output extends AnyOutputSchema | undefined = undefined,
  const middlewares extends readonly Middleware<any>[] = readonly [],
>(
  config: CommandConfig<args, env, options, output, middlewares>,
): Command<args, env, options, output, middlewares> {
  return config as Command<args, env, options, output, middlewares>
}
