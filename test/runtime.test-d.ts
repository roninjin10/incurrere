import { expectTypeOf, test } from 'bun:test'

import {
  createCaller,
  createCommand,
  createMiddleware,
  defineRoutes,
  z,
} from 'incurrere'

const auth = createMiddleware(async (_c, next) => {
  return next({ context: { user: { id: 'usr_1', team: 'acme' } } })
})

export const typedCommand = createCommand({
  middleware: [auth],
  args: z.object({ name: z.string() }),
  output: z.object({ owner: z.string() }),
  run(c) {
    expectTypeOf(c.ctx.user.id).toMatchTypeOf<string>()
    expectTypeOf(c.ctx.user.team).toMatchTypeOf<string>()
    // @ts-expect-error -- middleware context contains no account property.
    c.ctx.account
    // @ts-expect-error -- CTA paths are constrained to the generated registry.
    c.cta('/bogus')
    return c.ok({ owner: c.ctx.user.id })
  },
})

const routes = defineRoutes([
  {
    path: '/type/owner',
    meta: { description: 'Get an owner' },
    load: async () => ({ Command: typedCommand }),
  },
])

const caller = createCaller(routes)

test('caller input and output follow the registry', async () => {
  const output = await caller('/type/owner', { args: { name: 'acme.com' } })
  expectTypeOf(output).toEqualTypeOf<{ owner: string }>()

  // @ts-expect-error -- required command args are missing.
  caller('/type/owner')
  // @ts-expect-error -- the args schema requires a string.
  caller('/type/owner', { args: { name: 123 } })
  // @ts-expect-error -- caller paths are constrained to the generated registry.
  caller('/bogus', {})
})

declare module 'incurrere' {
  interface Register {
    '/type/owner': typeof typedCommand
  }
}
