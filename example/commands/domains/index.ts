// Group metadata for `deployctl domains`, and the handler for invoking it bare.
// Drop run() to fall back to incur's group help.
import { createCommand } from 'incurrere'

export const Command = createCommand({
  description: 'Manage custom domains',
  async run(c) {
    return c.ok(
      { hint: 'Use a subcommand' },
      {
        cta: [
          c.cta('/domains/list', { description: 'List domains' }),
          c.cta('/domains/add', { description: 'Attach a domain' }),
        ],
      },
    )
  },
})
