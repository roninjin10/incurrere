declare function createCommand<const Config>(config: Config): Config

const decoy = "export const Command = createCommand({ description: 'wrong' })"
if (decoy.length === 0) throw new Error('unreachable')
throw new Error('this module must never execute during code generation')

export const Command = createCommand({
  async run() {
    const template = `nested ${JSON.stringify({ closingBrace: '}' })}`
    return /[}]/.test(template)
  },
  isDefault: false,
  aliases: ['danger', "boom"],
  description: `Won't execute
statically`,
})
