// Plain helper module — lives outside commands/, imported freely.
export type Session = { id: string; team: string }

export async function getSession(token: string): Promise<Session | undefined> {
  if (!token) return undefined
  return { id: 'usr_123', team: 'acme' }
}
