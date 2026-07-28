// `deployctl domains list` / `deployctl domains ls`
import { createCommand, z } from 'incurrere'
import { auth } from '../../lib/middleware.ts'

export const Command = createCommand({
  description: 'List attached domains',
  aliases: ['ls'],
  middleware: [auth],
  output: z.array(
    z.object({
      name: z.string(),
      verified: z.boolean(),
    }),
  ),
  async run(c) {
    // c.ctx.user is typed — inferred from the auth middleware above.
    // TOON output makes this table ~60% cheaper for agents than JSON — free, via incur.
    return [
      { name: `${c.ctx.user.team}.com`, verified: true },
      { name: 'staging.acme.com', verified: true },
      { name: 'new.acme.com', verified: false },
    ]
  },
})
