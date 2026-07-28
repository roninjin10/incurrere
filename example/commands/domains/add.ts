// `deployctl domains add <name>` — auth middleware provides typed c.ctx.user,
// inferred from the middleware array. No registry, no path literal.
import { createCommand, z } from 'incurrere'
import { auth } from '../../lib/middleware.ts'

export const Command = createCommand({
  description: 'Attach a custom domain',
  middleware: [auth],
  args: z.object({
    name: z.string().describe('Domain name, e.g. acme.com'),
  }),
  output: z.object({
    name: z.string(),
    owner: z.string(),
    verification: z.object({ type: z.literal('TXT'), value: z.string() }),
  }),
  async run(c) {
    return c.ok(
      {
        name: c.args.name,
        owner: c.ctx.user.id,
        verification: { type: 'TXT', value: `deployctl-verify=${crypto.randomUUID()}` },
      },
      { cta: [c.cta('/domains/list', { description: 'Confirm the domain is attached' })] },
    )
  },
})
