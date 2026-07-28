// Middleware lives anywhere — commands import what they use.
// Context added via next({ context }) is typed on c.ctx in every command
// that lists the middleware.
import { createMiddleware } from 'incurrere'
import { getSession } from './auth.ts'

export const timing = createMiddleware(async (c, next) => {
  const startedAt = performance.now()
  return next({ context: { startedAt } })
})

export const auth = createMiddleware(async (c, next) => {
  const user = await getSession(process.env.DEPLOY_TOKEN ?? '')
  if (!user) return c.error('Not logged in. Run `deployctl login` first.')
  return next({ context: { user } })
})
