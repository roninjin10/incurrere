// `deployctl` with no arguments.
import { createCommand, z } from 'incurrere'

export const Command = createCommand({
  description: 'Show project status',
  output: z.object({
    project: z.string(),
    deployments: z.number(),
    domains: z.number(),
  }),
  async run(c) {
    return c.ok(
      { project: 'acme', deployments: 12, domains: 3 },
      {
        cta: [
          c.cta('/deploy', { args: { env: 'staging' }, description: 'Deploy the latest commit' }),
          c.cta('/domains/list', { description: 'List attached domains' }),
        ],
      },
    )
  },
})
