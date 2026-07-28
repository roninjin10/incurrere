import { describe, expect, test } from 'bun:test'

import {
  createCaller,
  createCli,
  createCommand,
  createMiddleware,
  defineRoutes,
  z,
} from 'incurrere'

describe('runtime', () => {
  test('help uses manifest metadata without loading command modules', async () => {
    let loads = 0
    const command = createCommand({
      description: 'A lazy command',
      async run(c) {
        return c.ok({ loaded: true })
      },
    })
    const routes = defineRoutes([
      {
        path: '/lazy',
        meta: { description: 'A lazy command' },
        load: async () => {
          loads++
          return { Command: command }
        },
      },
    ])
    const cli = createCli('test', { routes })
    let stdout = ''

    await cli.serve(['--help'], {
      exit: () => {},
      stdout: (value) => {
        stdout += value
      },
    })

    expect(stdout).toContain('lazy')
    expect(stdout).toContain('A lazy command')
    expect(loads).toBe(0)
  })

  test('createCaller parses input and output through command schemas', async () => {
    const command = createCommand({
      args: z.object({ value: z.number() }),
      options: z.object({ double: z.boolean().default(false) }),
      output: z.object({ result: z.number() }),
      run(c) {
        return c.ok({ result: c.args.value * (c.options.double ? 2 : 1) })
      },
    })
    const routes = defineRoutes([
      {
        path: '/test/calculate',
        meta: { description: 'Calculate a value' },
        load: async () => ({ Command: command }),
      },
    ])
    const caller = createCaller(routes)

    await expect(
      caller('/test/calculate', {
        args: { value: 4 },
        options: { double: true },
      }),
    ).resolves.toEqual({ result: 8 })
  })

  test('middleware is outermost-first and merges context', async () => {
    const events: string[] = []
    const global = createMiddleware(async (c, next) => {
      events.push('global:before')
      const result = await next({ context: { requestId: 'req_1' } })
      events.push('global:after')
      return result
    })
    const commandMiddleware = createMiddleware(async (c, next) => {
      events.push(`command:${c.ctx.requestId}`)
      const result = await next({ context: { user: { id: 'usr_1' } } })
      events.push('command:after')
      return result
    })
    const command = createCommand({
      middleware: [commandMiddleware],
      output: z.object({
        requestId: z.string(),
        userId: z.string(),
      }),
      run(c) {
        events.push('run')
        const ctx = c.ctx as typeof c.ctx & { requestId: string }
        return c.ok({
          requestId: ctx.requestId,
          userId: c.ctx.user.id,
        })
      },
    })
    const routes = defineRoutes([
      {
        path: '/test/context',
        meta: { description: 'Read middleware context' },
        load: async () => ({ Command: command }),
      },
    ])

    const caller = createCaller(routes, { middleware: [global] })
    await expect(caller('/test/context')).resolves.toEqual({
      requestId: 'req_1',
      userId: 'usr_1',
    })
    expect(events).toEqual([
      'global:before',
      'command:req_1',
      'run',
      'command:after',
      'global:after',
    ])
  })

  test('middleware can short-circuit without running the command', async () => {
    const events: string[] = []
    const blocked = createMiddleware(async (c, _next) => {
      events.push('blocked')
      return c.error('Access denied')
    })
    const command = createCommand({
      middleware: [blocked],
      run() {
        events.push('run')
        return 'unreachable'
      },
    })
    const routes = defineRoutes([
      {
        path: '/test/blocked',
        meta: { description: 'Blocked command' },
        load: async () => ({ Command: command }),
      },
    ])

    const caller = createCaller(routes)
    await expect(caller('/test/blocked')).rejects.toThrow('Access denied')
    expect(events).toEqual(['blocked'])
  })
})

declare module 'incurrere' {
  interface Register {
    '/test/blocked': ReturnType<typeof blockedCommandForRegister>
    '/test/calculate': ReturnType<typeof calculateCommandForRegister>
    '/test/context': ReturnType<typeof contextCommandForRegister>
  }
}

function blockedCommandForRegister() {
  return createCommand({ run: () => undefined })
}

function calculateCommandForRegister() {
  return createCommand({
    args: z.object({ value: z.number() }),
    options: z.object({ double: z.boolean().default(false) }),
    output: z.object({ result: z.number() }),
    run: () => ({ result: 0 }),
  })
}

function contextCommandForRegister() {
  return createCommand({
    output: z.object({ requestId: z.string(), userId: z.string() }),
    run: () => ({ requestId: '', userId: '' }),
  })
}
