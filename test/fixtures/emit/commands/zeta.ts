declare function createCommand<const Config>(config: Config): Config

export const Command = createCommand({
  aliases: ['z'],
  description: 'Last command',
})
