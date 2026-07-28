// `deployctl deploy <env>` — args, options, env, output, aliases, and a typed CTA.
// Command name comes from the file path: commands/deploy.ts → `deploy`.
import { createCommand, z } from 'incurrere'

export const Command = createCommand({
  description: 'Deploy an application',
  aliases: ['d'],
  args: z.object({
    env: z.enum(['staging', 'production']).describe('Target environment'),
  }),
  options: z.object({
    force: z.boolean().optional().describe('Skip confirmation'),
    message: z.string().optional().describe('Deploy annotation'),
  }),
  env: z.object({
    DEPLOY_TOKEN: z.string().describe('API token, from `deployctl login`'),
  }),
  output: z.object({
    url: z.string(),
    duration: z.number(),
  }),
  async run(c) {
    if (c.args.env === 'production' && !c.options.force)
      return c.error('Refusing to deploy to production without --force')

    const started = performance.now()
    const url = `https://${c.args.env}.acme.example.com`
    return c.ok(
      { url, duration: (performance.now() - started) / 1000 },
      { cta: [c.cta('/logs', { description: 'Tail the new deployment' })] },
    )
  },
})
