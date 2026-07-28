// `deployctl logs` — streaming output via an async generator run().
import { createCommand, z } from 'incurrere'

export const Command = createCommand({
  description: 'Tail deployment logs',
  options: z.object({
    lines: z.number().default(20).describe('Number of lines to replay'),
  }),
  async *run(c) {
    for (let i = 0; i < c.options.lines; i++) {
      yield { level: 'info', message: `request handled in ${5 + i}ms` }
    }
  },
})
